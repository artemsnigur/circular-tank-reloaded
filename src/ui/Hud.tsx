/**
 * React-rendered HUD overlay.
 *
 * Every value here comes from the Zustand store, which is fed by
 * state/bridge.ts from Phaser events. There is no polling, no
 * requestAnimationFrame, and no reference to a Scene: a component re-renders
 * only when the specific slice it selected changes.
 *
 * The overlay is `pointer-events: none` so taps fall through to the canvas;
 * individual controls re-enable it for themselves.
 */
import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { buildStatusPages, initialPageIndex,
  revealPages,
} from '../game/waves/statusPages';
import { GameEvents } from '../game/events/GameEvents';
import { usePauseControl } from './usePauseControl';
import { PauseOverlay } from './PauseOverlay';
import { TouchControls } from './TouchControls';
import { formatNumber } from '../game/core/Functions';
import { healthColour } from '../game/ui/healthColour';
import {
  FADE_OUT_MS,
  SLIDE_OUT_DISTANCE,
  SLIDE_OUT_MS,
} from '../game/waves/countdownPanel';
import { WeaponIcon } from './WeaponIcon';
import { EnemyTile } from './EnemyTile';
import {
  ICON_SCALE,
  UNUSED_ICON_SCALE,
  otherSlotWeapon,
  specialIconAlpha,
} from '../game/ui/weaponPanel';
import { showingToast } from '../game/achievements/toastQueue';
import { previewForLevel } from '../game/levels/levelPreview';
import { achievementFrame, achievementTooltip } from '../game/achievements/achievementTooltip';
import { ACHIEVEMENT_CLIPS } from '../game/achievements/achievementArt';
import { ACHIEVEMENT_PAGE_EARNED } from '../game/waves/statusPages';
import { AchievementArt } from './AchievementArt';
import { DIFFICULTY_RANK, DIFFICULTY_SLOT } from '../game/levels/levelProgress';
import { medalTiers } from '../game/levels/medalTiers';
import { LevelModeIcon } from './LevelModeIcon';
import type { AchievementPage } from '../game/waves/statusPages';
import { siteCorner } from '../game/ui/infoTextSites';
import { useInfoText } from './useInfoText';
import type { LevelRef } from '../game/levels/levelProgress';
import type { Difficulty } from '../game/config/constants';
import {
  medalCuesBetween,
  medalRevealDurationMs,
  medalsShownAt,
} from '../game/waves/medalReveal';

const ACHIEVEMENT_TOAST_MS = 4000;

function CurrencyCounter(): React.ReactElement {
  // The worked example from the brief: a React counter driven by a Phaser
  // event. Drive the tank over a coin in the Gameplay scene and this updates.
  const currency = useGameStore((s) => s.currency);
  return (
    <div className="hud-stat hud-money" aria-live="polite" aria-label="Money">
      {/*
        `$` rather than the old coin glyph and "coins" label. The sign says
        what the number is in one character, so the label was spending a line
        of the corner on something the prefix already carries.

        Functions.formatNumber, not toLocaleString: the original always
        comma-groups, whereas toLocaleString yields "1 234" in fr-FR.
      */}
      <span className="hud-stat__value hud-money__value">${formatNumber(currency)}</span>
    </div>
  );
}

function HealthBar(): React.ReactElement {
  const health = useGameStore((s) => s.health);
  const maxHealth = useGameStore((s) => s.maxHealth);
  const fraction = maxHealth > 0 ? health / maxHealth : 0;
  const pct = Math.round(fraction * 100);

  return (
    <div
      className="hud-health"
      role="progressbar"
      aria-valuenow={health}
      aria-valuemin={0}
      aria-valuemax={maxHealth}
      aria-label="Tank health"
    >
      {/*
        The colour is computed from the *unrounded* fraction and applied as a
        flat fill. It was a red-amber-green gradient sized to the bar, which
        made the colour a property of where you looked along the bar rather
        than of how much health was left — so a full bar showed its own red end
        at all times. See `healthColour`.
      */}
      <div
        className="hud-health__fill"
        style={{ width: `${pct}%`, backgroundColor: healthColour(fraction) }}
      />
      <span className="hud-health__text">
        {health}/{maxHealth}
      </span>
    </div>
  );
}

function WaveIndicator(): React.ReactElement | null {
  const wave = useGameStore((s) => s.wave);
  const mode = useGameStore((s) => s.levelMode);
  const enemiesKilled = useGameStore((s) => s.enemiesKilled);
  const enemiesTotal = useGameStore((s) => s.enemiesTotal);
  const flagsCaptured = useGameStore((s) => s.flagsCaptured);
  const flagsTotal = useGameStore((s) => s.flagsTotal);
  if (wave <= 0) return null;

  /*
   * Progress, not a countdown, and one line for every mode.
   *
   * It read "17 left", and on Flag and Boss levels "N on screen", which was
   * the live arena population rather than progress towards anything. The live
   * figure is gone: it moves every second, it goes *up* when the level spawns,
   * and nothing a player does with it is a decision.
   *
   * A Flag level is measured in flags because that is what ends it
   * (`waveState.isWaveComplete` — `flagsLeft <= 0`); every other mode is
   * measured in kills.
   */
  const onFlags = mode === 'Flag';
  const done = onFlags ? flagsCaptured : enemiesKilled;
  const total = onFlags ? flagsTotal : enemiesTotal;
  const verb = onFlags ? 'collected' : 'killed';

  return (
    <div className="hud-stat hud-stat--right">
      <span className="hud-stat__label">level {mode !== 'Normal' ? `· ${mode}` : ''}</span>
      <span className="hud-stat__value">{wave}</span>
      <span className="hud-stat__sub">
        {done}/{total} {verb}
      </span>
    </div>
  );
}

/**
 * The two reload bars and the weapon name —
 * `PartInterface.drawReloadBars` (`:746-778`).
 *
 * **Replaced an invented magazine readout in T78.** It showed `12/12` from
 * `PLACEHOLDER_AMMO`; the original has no magazine at all (`ammo`, `magazine`
 * and `clipSize` appear zero times in its three gameplay files). These are
 * cooldown fills — see `weapons/reloadBars.ts`.
 *
 * ── No `capacity <= 0` guard, deliberately ────────────────────────────────
 * The old component returned null on `capacity <= 0`, and a stray
 * `capacity: 0` emit once took the **weapon name** down with it — the
 * guard-scoping case in `docs/PORTING.md`. A fill of 0 is a perfectly ordinary state
 * (just fired, or mid-countdown), so there is nothing here that should hide the
 * whole readout. The secondary bar is the only conditional part, and it is
 * conditional on *having a secondary*, which is what `secondaryName` says.
 */
/**
 * The socket's drawn size, in CSS pixels.
 *
 * The AS3 draws a 30-unit socket at `scaleX = 1.25` — 37.5 stage units, in a
 * HUD band this port does not have (`A5`). 34 is that figure fitted to the
 * bottom row: the reload bars beside it are `2.5rem` tall, and an icon larger
 * than 34 makes the row taller than the health bar next to it. The **ratio**
 * between the two icon sizes is the part that carries meaning, and that comes
 * from `weaponPanel.ts` rather than from a second literal here.
 */
const ICON_SIZE = 34;

function ReloadReadout(): React.ReactElement {
  const primary = useGameStore((s) => s.reloadPrimary);
  const secondary = useGameStore((s) => s.reloadSecondary);
  const weapon = useGameStore((s) => s.weapon);
  const secondaryName = useGameStore((s) => s.secondaryName);
  const equipped = useGameStore((s) => s.equippedWeapons);
  const slot = useGameStore((s) => s.weaponSlot);
  const secondaryReady = useGameStore((s) => s.secondaryReady);

  // `WeaponInterface.as:44-51` with `PartInterface.as:242` — the other slot,
  // or nothing at all when only one primary is equipped.
  const other = otherSlotWeapon(equipped, slot);

  return (
    <div className="hud-reload">
      {/* Each icon pairs with its own bar, as the AS3 pairs `reloadBar1` with
          `bgWeapon` and `reloadBar2` with `bgWeapon2` (`:262`, `:266`). The
          port's earlier layout stacked both bars together and both names
          together, which gave no clue which bar belonged to which weapon. */}
      <div className="hud-reload__slots">
        <div className="hud-reload__slot">
          {/* The unused slot's preview, smaller — `:28` against `:33`. It sits
              before the weapon in hand because that is the order the AS3 puts
              them in on screen (`x = bgWeapon.x - 20` against `+ 37`). */}
          {other !== null && (
            <WeaponIcon
              weapon={other}
              size={ICON_SIZE * (UNUSED_ICON_SCALE / ICON_SCALE)}
              label={`${other} (press Q to switch)`}
            />
          )}
          <WeaponIcon weapon={weapon} size={ICON_SIZE} label={weapon} />
          <ReloadBar fill={primary} label={`${weapon} reload`} />
        </div>

        {secondaryName !== null && (
          <div className="hud-reload__slot">
            <WeaponIcon
              weapon={secondaryName}
              size={ICON_SIZE}
              opacity={specialIconAlpha(secondaryReady)}
              label={secondaryName}
            />
            <ReloadBar fill={secondary} label={`${secondaryName} reload`} />
          </div>
        )}
      </div>

      {/*
        The names stay, as text, beneath the art.

        The AS3 has no weapon *name* anywhere in its HUD — the picture is the
        whole readout there. Kept here for two reasons that do not apply to the
        original: the icons are decorative and `aria-hidden`, so removing this
        would leave a screen reader with two unlabelled bars; and a player who
        has not memorised 24 glyphs has nothing else to read. Recorded as `A21`.
      */}
      <div className="hud-reload__names">
        <span className="hud-reload__weapon">{weapon}</span>
        {secondaryName !== null && (
          <span className="hud-reload__secondary">{secondaryName}</span>
        )}
      </div>
    </div>
  );
}

/**
 * One bar. `fill` is 0-1; the AS3 draws it as `height/80` upward from the
 * bottom (`:764`), which is what `align-self: flex-end` reproduces.
 */
function ReloadBar({ fill, label }: { fill: number; label: string }): React.ReactElement {
  const percent = Math.round(Math.min(1, Math.max(0, fill)) * 100);
  return (
    <div
      className="hud-reload__track"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div className="hud-reload__fill" style={{ height: `${percent}%` }} />
    </div>
  );
}

/** Medals earned, always three glyphs so the panel height does not jump. */
/**
 * The medals, stamped in one at a time — `ScreenStatus.as:1147-1163`.
 *
 * ── The animation must never change the outcome ───────────────────────────
 * `aria-label` carries the **final** count from the first render, not the
 * count currently showing. A screen reader announcing "1 of 3 medals" and then
 * "2 of 3" as the icons arrive would turn a presentation detail into a
 * different result; the visual reveal is `aria-hidden` for the same reason.
 *
 * The timer only decides how many of the earned medals are *drawn*. `value` is
 * `medalsForHp`'s output and is never recomputed here.
 */
function MedalRow({
  value,
  mode,
  difficulty,
}: {
  value: number;
  /** The level's mode, which picks the medal's shape. */
  mode: string;
  /** The run's difficulty, which picks its colour. */
  difficulty: Difficulty;
}): React.ReactElement {
  const [shown, setShown] = useState(() => medalsShownAt(0, value));

  useEffect(() => {
    // Reset for a new result, then walk the stamps. `startedAt` rather than a
    // frame count: the elapsed-time model is what makes the cue times the AS3's
    // regardless of how often this ticks — the same substitution
    // `tickCountdown` makes, and `flames.ts:38-42` before it.
    const startedAt = performance.now();
    let previous = 0;
    setShown(medalsShownAt(0, value));

    const id = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      for (const cue of medalCuesBetween(previous, elapsed, value)) {
        GameEvents.emit('ui:sound', { name: cue });
      }
      previous = elapsed;
      setShown(medalsShownAt(elapsed, value));
      if (elapsed >= medalRevealDurationMs(value)) window.clearInterval(id);
    }, 40);

    return () => window.clearInterval(id);
  }, [value]);

  /*
   * ── The tier is derived, not restated ──────────────────────────
   *
   * A medal's colour is the highest difficulty that reached its slot, and
   * `medalTiers` is that rule, ported and tested. Rather than write
   * "Hard is gold" a second time here, this builds the `LevelValues` triple a
   * run of `value` medals at `difficulty` would produce and asks `medalTiers`
   * what colour it earns. Two copies of a mapping drift; one does not.
   */
  const values: [number, number, number] = [0, 0, 0];
  values[DIFFICULTY_SLOT[difficulty]] = value;
  const tiers = medalTiers(values);

  return (
    <p className="level-outcome__medals" aria-label={`${value} of 3 medals`}>
      {/*
        The same icon the level grid and the detail panel draw, in the same
        three tier colours — `ScreenLevelSelect.as:874` builds it from the
        level's *mode*, so a Flag level earns flags and a Boss level skulls.
        This was three text stars in `--accent` red until T206, which is both
        the wrong shape and a colour that means danger.

        An unearned slot draws the same icon in an empty socket rather than
        being absent, so the row does not resize as the stamps land — the same
        treatment the level detail panel uses (`A44`).
      */}
      <span className="level-outcome__medal-row" aria-hidden="true">
        {Array.from({ length: 3 }, (_, i) => (
          <span
            key={i}
            className={`level-outcome__medal${
              i < shown ? ` level-outcome__medal--earned medal--${tiers[i] ?? 'bronze'}` : ''
            }`}
          >
            <LevelModeIcon mode={mode} className="level-outcome__medal-icon" />
          </span>
        ))}
      </span>
    </p>
  );
}

/**
 * End-of-level results, with reveals over the top — `ScreenStatus`, diverged.
 *
 * ── What the AS3 does ─────────────────────────────────────────────────────
 * One stack of pages, results → achievements → enemies, opening on the **last**
 * (`:431`). The exit buttons sit on the results page only (`:939-960`), so the
 * reveals cannot be skipped, only walked back through. The AS3's exits are
 * Play Again and Next Level; it has **no menu button at all**, and no route to
 * choose a different level.
 *
 * ── What this port does, deliberately ───────────────────────────────
 * The results open first, and the reveals are a **pop-up over them** rather
 * than pages behind them. A summary line on the results records what was
 * unlocked, so dismissing the pop-up does not lose the information — in the
 * AS3 it could not be missed, because it was a page you had to walk through.
 *
 * The reveal *content* is untouched. Only its place in the sequence moved.
 *
 * `Level select` is also added, alongside the AS3's Next Level and Play Again:
 * the original leaves the screen only forwards or by replaying, which strands
 * a player who wants a different level. It reuses the existing `ui:goto`
 * LevelSelect route rather than introducing a second path.
 *
 * Full reasoning in `docs/DIFFERENCES.md`.
 */
/**
 * The Next Level button and its preview panel — `ButtonNextLevel.as`.
 *
 * `:335` composes a six-line summary and `:208` hands it to the panel with
 * `"AllEnemiesInLevel"`, which appends one line per enemy type in the level the
 * button leads to. That is the whole of the special type: a roster preview, so
 * the player can see what is coming before committing.
 *
 * **The coordinates come from the outcome, not from arithmetic here.** `:191-207`
 * computes the next level inline — `level + 1`, rolling to the next world, and
 * `0` when there is none. This port already had that rule wrong once by
 * duplicating it in the view (it sent `level + 1`, which is wrong at a world
 * boundary), so the scene owns it and this reads `outcome.nextLevel`. The AS3's
 * `nextLevel = 0` branch has no equivalent: a null here hides the button.
 */
function NextLevelButton({
  next,
  difficulty,
  onPlay,
}: {
  next: LevelRef;
  difficulty: Difficulty;
  onPlay: () => void;
}): React.ReactElement {
  const preview = previewForLevel(next.world, next.level, difficulty);

  const hover = useInfoText({
    text: preview?.summary ?? '',
    ...siteCorner('ButtonNextLevel.as:208'),
    enemyRows: preview?.rows,
  });

  return (
    <button
      type="button"
      className="hud__button hud__button--primary"
      onClick={onPlay}
      {...hover}
    >
      Next level ›
    </button>
  );
}

/**
 * The Achievement reveal page — `ScreenStatus.as:962-1005`.
 *
 * ── The icon exists so the tooltip has something to hang on ───────────────
 * `:1000-1004` places the achievement's own clip at (480, 374) with
 * `onStatusScreen = true`, which is the **only** thing that flag does: it flips
 * the panel's corner at `Achievement.as:103`. The AS3 page shows the *title*
 * only (`:971`), so there the tooltip is the sole way to read the description.
 *
 * **This port already shows the description as page text, so the tooltip
 * duplicates it — and it is built anyway, deliberately.** Recorded here so a
 * later reader does not delete it as an oversight: it was added for port
 * completeness with the duplication understood, not by accident.
 *
 * The text comes from `achievementTooltip`, the same function the achievements
 * board uses, so the two screens cannot drift.
 */
function AchievementReveal({
  page,
  difficulty,
}: {
  page: AchievementPage;
  difficulty: Difficulty;
}): React.ReactElement {
  // The page exists because this was just earned, and on this difficulty —
  // `ScreenStatus.as:986-998` reads `levelDifficulty` for the same reason.
  const earnedOn = DIFFICULTY_RANK[difficulty];
  const state = {
    ...page,
    earned: ACHIEVEMENT_PAGE_EARNED,
    difficulty: page.difficultyMatters ? earnedOn : null,
  };
  const tip = achievementTooltip(state);

  const hover = useInfoText({
    text: tip.text,
    ...siteCorner('Achievement.as:103'),
    titleLength: tip.titleLength,
    noteLength: tip.noteLength,
  });

  const clip = ACHIEVEMENT_CLIPS[page.id];
  // `achievementFrame` follows `thisState`; a clip whose achievement records no
  // difficulty has only two frames, so the index is clamped to what exists.
  const frame = Math.min(achievementFrame(state), clip?.frames.length ?? 1);
  const layers = clip?.frames[frame - 1] ?? [];

  return (
    <>
      <p className="level-outcome__eyebrow">New Achievement</p>
      <h2 className="level-outcome__title">{page.title}</h2>

      {/*
        * Through the shared renderer. This page used to force every
        * layer to `100% x 100%` of a 64px square, which stretched any layer
        * that is not square. `BossOnlySpecial`'s emblem is 33.3 x 12.5, so it
        * was drawn at two and a half times its proper width.
        */}
      <AchievementArt
        className="achievement-icon"
        layers={layers}
        role="img"
        aria-label={page.title}
        {...hover}
      />

      <p className="level-outcome__body">{page.description}</p>
      {page.difficultyMatters && (
        <p className="level-outcome__note">Earned on {difficulty}</p>
      )}
    </>
  );
}

function LevelOutcomeOverlay(): React.ReactElement | null {
  const outcome = useGameStore((s) => s.levelOutcome);
  const clearLevelOutcome = useGameStore((s) => s.clearLevelOutcome);
  const difficulty = useGameStore((s) => s.difficulty);

  const pages = useMemo(
    () =>
      outcome
        ? buildStatusPages({
            newAchievements: outcome.newAchievements,
            newEnemies: outcome.newEnemies,
          })
        : [],
    [outcome],
  );
  const [page, setPage] = useState(0);
  // The reveals show over the results and can be dismissed. Opened whenever a
  // result arrives that has any, which is the AS3's "you cannot miss this"
  // without its "you must page past this".
  const [revealsOpen, setRevealsOpen] = useState(false);

  const reveals = useMemo(() => revealPages(pages), [pages]);

  // Reset whenever a new result arrives, not on every render: paging back and
  // forth must not be undone by an unrelated update.
  useEffect(() => {
    setPage(initialPageIndex(pages));
    setRevealsOpen(revealPages(pages).length > 0);
  }, [pages]);

  if (!outcome) return null;

  const current = reveals[Math.min(page, reveals.length - 1)];
  const atFirst = page <= 0;
  const atLast = page >= reveals.length - 1;

  const retry = (): void => {
    clearLevelOutcome();
    GameEvents.emit('ui:goto', { key: 'Gameplay' });
  };

  // Straight into the next level, skipping the trip through level select.
  // The scene owns the level tables and the unlock rule and hands over the
  // coordinates, so this does no arithmetic: it used to send `level + 1`,
  // which is wrong at a world boundary, where the next level is (world + 1, 1).
  const playNext = (): void => {
    if (!outcome.nextLevel) return;
    clearLevelOutcome();
    // The difficulty is the live preference rather than one captured at the
    // start of the finished level: `ScreenLevelSelect.levelDifficulty` is a
    // global the AS3 reads afresh at every level start, and nothing on this
    // overlay can change it, so the two agree.
    GameEvents.emit('ui:start-game', { ...outcome.nextLevel, difficulty });
  };

  /**
   * Added by this port; the AS3 leaves this screen only forwards or by
   * replaying. Reuses the existing route rather than a second path — the
   * level-select screen already owns the unlock rule and the world pin.
   */
  const toLevelSelect = (): void => {
    clearLevelOutcome();
    GameEvents.emit('ui:goto', { key: 'LevelSelect' });
  };

  return (
    <div className="level-outcome" role="dialog" aria-label="Level results">
      {/*
        ── Above the results, in flow ──────────────────────────────
        This was absolutely positioned at `top: 12%` so it would sit *above*
        the panel rather than over it. That offset was tuned against the panel
        as it was; T206 grew the panel — a stats grid with its own padding,
        medal sockets, and the buttons stacked onto two rows — and the reveal
        did not move, so the two began to overlap.

        A percentage cannot be re-tuned into a guarantee, because the panel's
        height depends on the outcome: how many medals, whether there is a next
        level, how long the enemy's description runs. So the reveal is a normal
        flex child now and the container spaces the two. They cannot intersect,
        whatever either one measures.

        First in the DOM as well as on screen: it is the thing demanding
        attention, so a screen reader should reach it before the score.
      */}
      {revealsOpen && current && (
        <div className="level-outcome__reveal" role="dialog" aria-label="New unlocks">
          {current.type === 'Achievement' && (
            <AchievementReveal page={current} difficulty={difficulty} />
          )}

          {current.type === 'Enemy' && (
            <>
              {/*
                The enemy itself, above its name.

                The overlay announced a discovery and then showed no picture of
                what was discovered, which is the one thing a player wants from
                it. `layers` is resolved when the page is built, so this never
                touches the art table: `EnemyTile` has no idea which enemy it
                draws, and that is what stops any edit here leaking an unmet
                enemy's glyph.
              */}
              <EnemyTile
                layers={current.layers}
                label={current.displayName}
                size="clamp(3.5rem, 9vh, 5.5rem)"
              />
              <p className="level-outcome__eyebrow">New Enemy</p>
              <h2 className="level-outcome__title">{current.displayName}</h2>
              <p className="level-outcome__body">{current.description}</p>
            </>
          )}

          <button
            type="button"
            className="hud__button hud__button--primary"
            onClick={() => setRevealsOpen(false)}
          >
            Continue
          </button>

        {reveals.length > 1 && (
          <nav className="level-outcome__pager" aria-label="Results pages">
            <button
              type="button"
              className="level-outcome__arrow"
              disabled={atFirst}
              aria-label="Previous page"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              ‹
            </button>
            <span className="level-outcome__count">
              {page + 1} / {reveals.length}
            </span>
            <button
              type="button"
              className="level-outcome__arrow"
              disabled={atLast}
              aria-label="Next page"
              onClick={() => setPage((p) => Math.min(reveals.length - 1, p + 1))}
            >
              ›
            </button>
          </nav>
        )}
        </div>
      )}

      <div className="level-outcome__panel">
        {(
          <>
            {/*
              ── No VICTORY / DEFEAT banner ────────────────────────────
              `ScreenStatus.as:446-457` heads the results with `TitleVictory`
              or `TitleDefeat` art. Removed by request: the medals, the stats
              and the buttons already say which happened, and a word in
              48-point type over the top of them says it a second time.

              **The heading itself stays**, visually hidden. It is the dialog's
              `<h2>`, so a screen reader still meets the outcome as a heading
              rather than inferring it from the buttons — the word is gone from
              the screen, not from the page.
            */}
            <h2 className="level-outcome__title visually-hidden">
              {outcome.result === 'won' ? 'Victory' : 'Defeat'}
            </h2>
            <MedalRow value={outcome.medals} mode={outcome.mode} difficulty={difficulty} />
            <dl className="level-outcome__stats">
              <div>
                <dt>Level</dt>
                <dd>{outcome.level}</dd>
              </div>
              <div>
                <dt>Kills</dt>
                <dd>{outcome.kills}</dd>
              </div>
              <div>
                <dt>Coins</dt>
                <dd>{outcome.currency}</dd>
              </div>
            </dl>
            <div className="level-outcome__actions">
              {outcome.nextLevel !== null && (
                <NextLevelButton
                  next={outcome.nextLevel}
                  difficulty={difficulty}
                  onPlay={playNext}
                />
              )}
              <button type="button" className="hud__button" onClick={retry}>
                {outcome.result === 'won' ? 'Replay' : 'Retry'}
              </button>
              {/*
                Menu was here until T208. The title bar's crest goes home from
                every screen now (`A59`), so a fourth button repeating it made
                the row longer without making anything reachable.
              */}
              <button type="button" className="hud__button" onClick={toLevelSelect}>
                Level select
              </button>
            </div>
            {reveals.length > 0 && !revealsOpen && (
              <button
                type="button"
                className="hud__button hud__button--ghost"
                onClick={() => {
                  setPage(0);
                  setRevealsOpen(true);
                }}
              >
                Show what you unlocked
              </button>
            )}
          </>
        )}

      </div>

    </div>
  );
}

/**
 * The achievement toast — `PartAchievements` (`:112-132`, `:262-274`).
 *
 * **One at a time, top right.** `:265` dequeues only when nothing is showing
 * and `:116-117` splices the head off, so six achievements earned together
 * produce six sequential toasts. `:125-126` right-aligns it 16px from the edge.
 *
 * The port previously rendered the whole queue as a centred column, which grew
 * downward into the centred results panel — the T74 finding. Neither the
 * stacking nor the count was the mechanism: **two centred overlays were**, and
 * the AS3 has neither.
 */
function AchievementToasts(): React.ReactElement | null {
  const queue = useGameStore((s) => s.achievements);
  const dismiss = useGameStore((s) => s.dismissAchievement);
  const showing = showingToast(queue);

  const showingId = showing?.id ?? null;

  useEffect(() => {
    if (!showing) return;
    // Only the head runs a timer. Dismissing it promotes the next, which is
    // what `:265`'s `achievementCurrent == ""` check does in the original.
    const id = window.setTimeout(
      () => dismiss(showing.id),
      Math.max(0, showing.at + ACHIEVEMENT_TOAST_MS - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [showing, dismiss]);

  useEffect(() => {
    // `:120` — `SoundManager.sfxArray.push("Achievement")` sits inside
    // `showAchievementFromQueue`, so the sound is bound to a toast being
    // **shown**, not to one being earned. A toast that arrives behind another
    // therefore sounds when it is promoted, not when it was unlocked.
    //
    // Keyed on the id so a re-render with the same head does not re-sound it.
    if (showingId === null) return;
    GameEvents.emit('ui:sound', { name: 'Achievement' });
  }, [showingId]);

  if (!showing) return null;

  return (
    <div className="hud-toasts" aria-live="polite">
      <div className="hud-toast" key={showing.id}>
        <span className="hud-toast__eyebrow">Achievement unlocked</span>
        <span className="hud-toast__title">{showing.title}</span>
      </div>
    </div>
  );
}


/**
 * The opening countdown panel — `PartInterface.as:303-308`.
 *
 * Four things stacked: the `BackgroundText` panel, the big digit, a
 * `"<Mode> Mode"` label and a red objective line. DOM rather than in-canvas
 * because every one of them is laid-out text, which is the split
 * `docs/TEXT_RENDERING.md` sets.
 *
 * ── The exit is CSS, and the numbers are the AS3's ────────────────────────
 * `:713-721` starts eight tweens on expiry: all four objects fade over 20
 * frames and slide up 168 units over 30. Those are `FADE_OUT_MS`,
 * `SLIDE_OUT_MS` and `SLIDE_OUT_DISTANCE`, fed to CSS custom properties so the
 * durations live with the source citation rather than in a stylesheet.
 *
 * The panel stays mounted through `running: false` so the transition can play;
 * the scene stops emitting once it has finished, and the null clears it.
 */
function CountdownPanel(): React.ReactElement | null {
  const countdown = useGameStore((s) => s.countdown);
  if (!countdown) return null;

  return (
    <div
      className={`hud-countdown${countdown.running ? '' : ' hud-countdown--out'}`}
      style={
        {
          '--countdown-fade-ms': `${FADE_OUT_MS}ms`,
          '--countdown-slide-ms': `${SLIDE_OUT_MS}ms`,
          '--countdown-slide': `${SLIDE_OUT_DISTANCE}px`,
        } as React.CSSProperties
      }
      // The digit changes four times in two seconds; announcing each one is
      // noise, and the objective line below carries the meaning.
      aria-hidden="true"
    >
      {/*
        Read top to bottom: what kind of level, what you must do, how long
        until it starts. The digit was first and largest, which put a number
        that means "wait" above the sentence that means "here is the level".

        The digit still ends up the biggest thing on the panel — it is a
        countdown — but it sits under the text it is counting towards, and its
        reserved height no longer pushes the briefing around as it changes.
      */}
      <div className="hud-countdown__panel">
        <span className="hud-countdown__mode">{countdown.mode}</span>
        <span className="hud-countdown__objective">{countdown.objective}</span>
        <span className="hud-countdown__digit">{countdown.label}</span>
      </div>
    </div>
  );
}

/**
 * Pause — `ButtonPause.as`, which the AS3 puts in the in-game interface.
 *
 * **This replaces the HUD's `Menu` button rather than joining it.** Pause is
 * the affordance a player reaches for mid-level, and its overlay already
 * carries the ways out: Resume, Reset Level, Quit Level. A second button that
 * left the level directly was a way to lose a run to a misclick, with no
 * confirmation in front of it.
 *
 * The main menu is still reachable, in two steps: Quit Level lands on level
 * select, and its dock reaches Options, which carries Exit to Menu. This used
 * to say "whose dock has it", which was true until T204 took the Main menu
 * button out of the bar — the route survived the change, the sentence did not.
 */
/**
 * The frame-rate readout — a port addition, off unless asked for.
 *
 * ── Two numbers, and the second is the point ──────────────────────────────
 * It shows the frame rate *and* the worst single frame in the last window,
 * because an average cannot answer "why does this not feel smooth". A clean
 * 144 Hz with one dropped frame a second still averages ~137, which reads as
 * almost perfect while the stutter is plainly visible. The worst frame shows
 * that dropped frame at full size. Full reasoning in `fpsMeter.ts`.
 *
 * ── Rendered from the store, computed in the scene ────────────────────────
 * No arithmetic here and no timer of its own. The scene measures with Phaser's
 * unsmoothed `rawDelta` and publishes a finished sample four times a second;
 * this draws it. A second implementation in the view is how the results
 * overlay's next-level maths went wrong once.
 *
 * `null` means nothing is measuring, and renders nothing — distinct from a
 * sample of zero, which would render "0 FPS".
 */
function FpsCounter(): React.ReactElement | null {
  const fps = useGameStore((s) => s.fps);
  if (fps === null) return null;

  return (
    <div
      className={`hud-fps${fps.hitch ? ' hud-fps--hitch' : ''}`}
      /* Polite, not assertive: it changes four times a second, and a live
         region that interrupted a screen reader at that rate would make the
         rest of the HUD unusable. `aria-hidden` would be the other defensible
         answer; this keeps it reachable on demand. */
      role="status"
      aria-live="off"
    >
      <span className="hud-fps__rate">
        {fps.fps}
        <span className="hud-fps__unit"> FPS</span>
      </span>
      {/* The worst frame carries its own label, because a bare second number
          on a HUD is a number nobody can act on. */}
      <span className="hud-fps__worst">worst {fps.worstMs.toFixed(1)} ms</span>
    </div>
  );
}

function PauseButton(): React.ReactElement {
  const paused = useGameStore((s) => s.paused);

  return (
    <button
      type="button"
      className="gloss-pill hud-pause"
      aria-label={paused ? 'Resume' : 'Pause'}
      aria-pressed={paused}
      onClick={() => GameEvents.emit('ui:pause', { paused: !paused })}
    >
      {/* Two bars and a triangle in CSS rather than a glyph: the display face
          has 581 glyphs and no guarantee of carrying either symbol, and a
          missing-glyph box in the corner of a live game is not recoverable. */}
      <span className="hud-pause__icon" aria-hidden="true" data-state={paused ? 'play' : 'pause'} />
    </button>
  );
}

export function Hud(): React.ReactElement | null {
  const activeScene = useGameStore((s) => s.activeScene);
  const inGame = activeScene === 'Gameplay';

  // Above the early return, because hooks must run unconditionally — and it
  // takes `inGame` rather than being placed after the guard for the same
  // reason. The trigger lives here rather than in `GameplayScene` because a
  // paused scene stops dispatching its own keys; see `usePauseControl`.
  usePauseControl(inGame);

  if (!inGame) return <AchievementToasts />;

  return (
    <div className="hud">
      {/*
        ── Two clusters and a hotbar, all along the bottom and right ───────
        T194 pulled the HUD out of two full-width rows into the corners. T195
        moved health down to the bottom-left; T196 sent the money back up, so
        each corner now carries one thing: money top-left, controls top-right,
        health bottom-left, weapons centred on the bottom edge.

        The middle is where the tank is and where the player is looking, and
        the whole centre band stays clear.
      */}
      {/*
        Money top-left, health bottom-left — requested T196, and they are
        deliberately not a pair. The money is a figure you check between
        fights; the health bar is read mid-fight, at the end of the screen
        nearest the action.
      */}
      <div className="hud__corner hud__corner--tl">
        <CurrencyCounter />
      </div>

      <div className="hud__corner hud__corner--tr">
        {/* One readout. `FlagCounter` was a second widget saying the same
            thing in the other direction ("N flags left"); T197 folded it into
            the line above, which now reads `3/20 collected` on a Flag level. */}
        <WaveIndicator />
        {/*
          Pause alone.

          `PartInterface.as` carries `bToggleSound` and `bToggleMusic` in the
          in-game HUD, and this port did too — the argument being that music
          you cannot silence mid-level is the case a toggle exists for. That is
          reversed by request: the combat HUD carries no audio control, and the
          two toggles plus both volume sliders live on the options screen.

          The consequence is real and is the point of writing it down here:
          **there is no way to mute during a level.** The AS3 also puts the
          toggles in the pause panel (`:426-476`), which is where they would go
          if that turns out to matter — see `PauseOverlay`.
        */}
        <div className="hud__controls">
          <PauseButton />
        </div>
        {/* Under the controls rather than in a corner of its own: it is read
            between glances at the action, and the top-right is already the
            cluster for things that are not the fight. */}
        <FpsCounter />
      </div>

      {/*
        The weapons, centred on the bottom edge — a hotbar, which is where
        every player already looks for one, and the one HUD element that is
        read *during* a fight rather than between them.
      */}
      <div className="hud__bottom">
        {/* Health alone in the bottom-left; the money moved back up in T196. */}
        <div className="hud__corner hud__corner--bl">
          <HealthBar />
        </div>
        <ReloadReadout />
      </div>

      <TouchControls />
      <CountdownPanel />
      {/* Above the countdown, below the results: a finished level clears
          `paused`, so the two can never stack. */}
      <PauseOverlay />
      <LevelOutcomeOverlay />
      <AchievementToasts />
    </div>
  );
}
