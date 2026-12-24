/**
 * Placeholder gameplay scene.
 *
 * Proves, in one screen:
 *   - a real extracted bitmap renders (351.png, the Desert ground tile),
 *   - a real extracted vector shape renders (3.svg, the tank body),
 *   - keyboard/WASD input drives arcade physics,
 *   - the camera scrolls over a room larger than the viewport, the way
 *     PartGameArea.as does,
 *   - in-canvas text uses the extracted font and respects the safe area,
 *   - gameplay events reach the React HUD with no polling.
 */
import Phaser from 'phaser';
import { SceneKeys } from '../config/constants';
import type { Difficulty } from '../config/constants';
import { GameEvents } from '../events/GameEvents';
import { PlayerTank, tankIsMobile } from '../entities/PlayerTank';
import type { PlayerInput } from '../entities/PlayerTank';
import { SHIELD_FRAMES, TANK_SIZES } from '../entities/tankArt';
import { enemyBulletSize, enemyBulletTexture } from '../enemies/enemyBulletArt';
import { Enemy } from '../entities/Enemy';
import { getSoundManager, publishAudioOptions, setAudioOption } from '../audio/soundService';
import { getLevel } from '../levels/levelData';
import { shouldRun } from '../waves/levelDoneGate';
import { crosshairVisible } from '../ui/crosshairVisibility';
import { MINIMAP_SIZE, minimapPlan, minimapScreenAnchor } from '../ui/minimap';
import { MARKER_CLIPS, MARKER_SHAPE_FILES } from '../ui/markerArt';
import {
  enemyMarker,
  flagMarker,
  flagPulseScale,
  markersApply,
  outsideWindow,
} from '../ui/offScreenMarkers';
import { shouldRunDuringCountdown } from '../waves/countdownGate';
import { endsIdleRun } from '../achievements/idleActivity';
import { countdownSkipped, createCountdown, tickCountdown } from '../waves/countdown';
import type { CountdownState } from '../waves/countdown';
import { countdownLabel, modeLabel, objectiveText } from '../waves/countdownPanel';
import { primaryBarFill, secondaryBarFill } from '../weapons/reloadBars';
import { isAudibleAt } from '../audio/onScreenGate';
import { musicForMode } from '../audio/musicCue';
import { secondaryReloadRuns, tutorialHoldsPlay } from '../tutorial/tutorialGates';
import { withTutorialEnabled } from '../tutorial/tutorialState';
import { readGameplayOptions } from '../options/gameplayOptions';
import { createFpsMeter, recordFrame, type FpsMeter } from '../ui/fpsMeter';
import {
  RED_CIRCLE_ART_RADIUS,
  RED_CIRCLE_SHAPE,
  WIPE_START_DEGREES,
  discScale,
  wantsIndicator,
  wipeEndDegrees,
} from '../enemies/bossLifeIndicator';
import { getOptionsStore } from '../save/optionsStore';
import {
  damageIndicatorOnHit,
  damageTintStrength,
  tickDamageIndicator,
} from '../player/damageIndicator';
import {
  TUTORIAL_CLIPS,
  TWEEN_FRAMES,
  jitterOffset,
  panelPosition,
  createJitterState,
  shapeSize as tutorialShapeSize,
} from '../tutorial/tutorialArt';
import type { TutorialPart } from '../tutorial/tutorialArt';
import type { TutorialId } from '../tutorial/tutorialData';
import { TOUCH_TUTORIAL_TEXT } from '../tutorial/touchTutorial';
import { createTouchInput, moveStick, stickAimPoint, stickDirections } from '../input/touchInput';
import type { TouchInput } from '../input/touchInput';
import { useGameStore } from '../../state/gameStore';
import {
  addTutorialsToQueue,
  completeTutorial,
  takeNextTutorial,
} from '../tutorial/tutorialState';
import { beginStep, createDefaultExitContext, tickStep } from '../tutorial/tutorialExit';
import type { ActiveStep } from '../tutorial/tutorialExit';
import { bombIndicatorView, medicRingScale } from '../effects/indicators';
import { iceIndicatorView, pickIceFrame } from '../effects/iceIndicator';
import { wallImpactBursts } from '../effects/wallImpact';
import { steppedPosition } from '../weapons/bullets';
import {
  MONEY_FIGURE_MIN,
  MONEY_FIGURE_OVERSAMPLE,
  MONEY_FIGURE_SCALE,
  dropAmount,
  figureFit,
  spawnMoney,
  tickCoin,
} from '../items/money';
import type { Coin } from '../items/money';
import { MONEY_CLIPS, coinRadius } from '../items/moneyArt';
import { nextLevelAfter } from '../levels/levelProgress';
import { groundFor } from '../levels/groundTexture';
import type { LevelSpec } from '../levels/levelData';
import {
  canSpawn,
  createWaveState,
  drawEnemy,
  registerEnemySpawned,
  registerSpawn,
  tickWave,
  specForDifficulty,
} from '../waves/waveState';
import type { WaveState } from '../waves/waveState';
import { placeWarning } from '../waves/spawnPlacement';
import { createWarning, tickWarnings, warningScale } from '../waves/warnings';
import type { Warning } from '../waves/warnings';
import { Bullet } from '../entities/Bullet';
import {
  createFiringState,
  fire,
  getWeapon,
  FLAME_RANGE_MULTIPLIER,
  resolveWeaponStats,
  tickFiring,
} from '../weapons/firing';
import type { FiringState, WeaponStats } from '../weapons/firing';
import type { WeaponSpec } from '../weapons/firing';
import { applyBulletDamage, findAllHits, findHit } from '../weapons/bullets';
import { flameLifetimeMax, FLAME_CROWD_RADIUS } from '../weapons/flames';
import { spawnCakePieces } from '../weapons/cake';
import { createBeam, findBeamHits } from '../weapons/laser';
import { findMagicTarget, magicVelocity } from '../weapons/magic';
import type { HitTarget } from '../weapons/bullets';
import { applyBomb, applyPoison } from '../enemies/statusEffects';
import { healedTo, isInHealRange } from '../enemies/enemyHealing';
import { canFireHook } from '../enemies/enemyGrapple';
import { flameBurnSounds } from '../audio/burningLoop';
import { bossDamageFactor, impactFeedback } from '../enemies/damageTypes';
import { isImmuneToDamage } from '../enemies/enemyStatMods';
import { PROJECTILE_ART, PROJECTILE_VARIANTS } from '../../assets/projectileArt';
import {
  createExplosion,
  explosionSound,
  findEnemiesInBlast,
} from '../weapons/explosions';
import type { ExplosionSpec } from '../weapons/explosions';
import { Explosion } from '../entities/Explosion';
import {
  getSecondary,
  placeMine,
  resolveSecondaryStats,
  sweepMines,
} from '../weapons/secondaries';
import type { SecondarySpec, SecondaryStats } from '../weapons/secondaries';
import { Mine } from '../entities/Mine';
import {
  createInitialUpgradeState,
  findUpgradeById,
  maxedUpgradeState,
} from '../upgrades/upgradeState';
import type { UpgradeState } from '../upgrades/upgradeState';
import { MAX_UPGRADE_LEVEL } from '../upgrades/upgradeData';
import { getPlayerProfile } from '../player/playerProfile';
import {
  bulletReflectChance,
  createShieldState,
  isReflectable,
  raiseShield,
  reflectBullet,
  reflectChance,
  shieldAlpha,
  shieldRadiusMultiplier,
  tickShield,
} from '../weapons/shield';
import type { ShieldState } from '../weapons/shield';
import {
  bounceGrenade,
  moveGrenade,
  throwGrenade,
  tickGrenade,
} from '../weapons/grenade';
import type { GrenadeState } from '../weapons/grenade';
import { spawnFan } from '../weapons/radialFan';
import { planBlastOn } from '../weapons/blastPlan';
import { sweepHazards } from '../weapons/hazardSweep';
import { displayFrame, layoutLevelProps, propScale } from '../levels/backgroundProps';
import { propShape, shapeSize } from '../levels/propArt';
import {
  advanceParticles,
  drawnParticle,
  presetFor,
  spawnParticles,
} from '../effects/particles';
import type { Particle, SpawnInput } from '../effects/particles';
import { particleShape } from '../effects/particleArt';
import { PARTICLE_RASTER_SCALE } from '../../assets/manifest';
import { PARTICLE_ANCHORS } from '../../assets/spriteGeometry';
import { separationBetween } from '../enemies/enemySeparation';
import { STRONG_WEAK_TIMER_MAX, impactBurst, impactClassOf } from '../effects/impactCue';
import { muzzleFlareFor } from '../effects/muzzleFlare';
import { applyKillReload, killReloadBonus } from '../upgrades/killReload';
import {
  createHazard,
  hazardAlpha,
} from '../weapons/groundHazard';
import type { GroundHazard, HazardType } from '../weapons/groundHazard';
import { advanceBall, ballIsOutOfBounds, throwBall , trailDue, BALL_TRAIL_SPACING} from '../weapons/ball';
import type { BallState } from '../weapons/ball';
import {
  nearestTargets,
  ROCKET_MUZZLE_OFFSET,
  ROCKET_RADIUS,
  ROCKET_SPEED,
} from '../weapons/rockets';
import type { SecondaryKind } from '../weapons/secondaries';
import { createLevelFlags } from '../achievements/achievementContext';
import type { LevelAchievementFlags } from '../achievements/achievementContext';
import type { PlayerProfile } from '../player/playerProfile';
import {
  chooseWeapon,
  nextSlot,
  resolveActivePrimary,
  resolveActiveSlot,
} from '../loadout/loadout';
import { isWaveComplete, registerEnemyKilled, registerFlagCaptured } from '../waves/waveState';
import { canCaptureFlag, placeFlag, tickFlag } from '../waves/flag';
import { deathExplosion } from '../enemies/enemyDeath';
import { devLevelSpec } from '../levels/devLevels';
import { campaignMoney } from '../config/campaignTuning';
import {
  advanceEnemyBullet,
  applyBulletToTank,
  homeTowardTank,
  turnRateFor,
  bulletAlpha,
  canShoot,
  createVolley,
  hitsTank,
  registerShot,
  tickShooter,
} from '../enemies/enemyFiring';
import type { EnemyBulletState } from '../enemies/enemyFiring';
import { getDifficultyProfile } from '../config/difficultyMultipliers';
import { DEFAULT_DIFFICULTY } from '../levels/difficultyOption';
import type { FlagState } from '../waves/flag';
import {
  createLevelOutcome,
  outcomeMusic,
  tickOutcome,
  TANK_DEATH_BLAST_RADIUS,
} from '../waves/levelOutcome';
import type { LevelOutcomeState } from '../waves/levelOutcome';
import {
  isTouchingTank,
  PUSHED_TIMER_MAX,
  resolveContact,
  TANK_MAX_HP,
} from '../player/tankDamage';
import { tankStartPosition } from '../player/tankMovement';
import { bankLevelOutcome } from '../player/levelBanking';
import type { LevelBankingResult } from '../player/levelBanking';
import { applyViewportToScene, getViewportController } from '../systems/ViewportController';
import {
  centredCameraBounds,
  marginGradientBands,
  outOfBoundsRects,
  roomFillZoom,
} from '../config/viewport';

/**
 * Used **only** when no level spec resolves.
 *
 * Every real room size comes from `LevelSpec.roomWidth`/`roomHeight`
 * (`levelDataModel` columns 0 and 1), which vary per level — 640x400, 800x600,
 * 900x720 and 640x960 all occur. This pair matches the largest "Defense" room
 * and used to be hardcoded for every level, which meant all 405 played at
 * 640x960 and the off-camera spawn search could never run (see
 * `resolveLevelSpec` and `docs/DIFFERENCES.md`).
 */
const FALLBACK_ROOM = { width: 640, height: 960 } as const;

/**
 * DEV-AID: stable per-enemy ids for the debug projection only.
 *
 * `__arena.enemies` is sorted by distance and sliced, so an enemy's **index
 * changes every frame** as things move and die. `--walls` classifies wall
 * contacts by comparing an enemy against its own previous sample, and keying
 * that on the index compared unrelated enemies: it reported 1-3 contacts a run
 * on levels where a boss sat against a wall for 152 consecutive samples, and 0
 * contacts for that boss.
 *
 * A `WeakMap` rather than a field on `Enemy`, so nothing in the game gains a
 * property that exists only for a harness, and dead enemies are collected
 * normally.
 */
const arenaDebugIds = new WeakMap<object, number>();
let arenaDebugNextId = 1;
function arenaDebugId(enemy: object): number {
  let id = arenaDebugIds.get(enemy);
  if (id === undefined) {
    id = arenaDebugNextId++;
    arenaDebugIds.set(enemy, id);
  }
  return id;
}

/**
 * Peak opacity of the margin fade, reached at the screen edge.
 *
 * The first attempt was a flat 45% rectangle and it read as a bar with a hard
 * line down it. A gradient to a slightly higher peak reads as distance rather
 * than as a wall, because nothing is uniform and nothing has an edge.
 */
const OUT_OF_BOUNDS_ALPHA = 0.55;

/** Live enemy fire. */
const ENEMY_BULLET_DEPTH = 11;
/** The shield ring, just above the tank and below enemy fire. */
const SHIELD_DEPTH = 9.5;
/** Thrown grenades roll on the ground, under everything that moves. */
/**
 * Which `Object*` clip a thrown grenade is — `:4001-4056` spawns one of three.
 *
 * Port-side knowledge, so it lives here rather than in the generated art table:
 * the SWF knows the three sprites exist, not which secondary throws which.
 */
const GRENADE_CLASS: Readonly<Record<string, string>> = {
  Grenade: 'ObjectGrenade',
  'Ice Grenade': 'ObjectIceGrenade',
  'Poison Grenade': 'ObjectPoisonGrenade',
};

const GRENADE_DEPTH = 1;
/**
 * Above the ground and its props, below anything that moves.
 *
 * Was `0`, which is **below** `PROP_DEPTH` — so background props drew over the
 * ice and lava, and a trail crossing scenery disappeared under it. The AS3
 * keeps trails in their own `groundLayer`, which sits above the background in
 * the original's display list; `0` reproduced the name and not the order.
 *
 * `0.75` puts it over the props at `0.5` and under the grenades at `1`, so
 * everything that moves — mines, money, enemies at `8`, the tank at `10` —
 * still reads in front of the patch it is standing on.
 */
const HAZARD_DEPTH = 0.75;
/** Above the tank and enemies — debris reads as being in front. */
const PARTICLE_DEPTH = 14;
/** `:2506` — `indicatorLayer`, above enemies and below particles. */
const INDICATOR_DEPTH = 9;

/**
 * Gap between the minimap and the safe-area corner.
 *
 * Not an AS3 figure — the original butts its panel against the stage edge
 * (`:660`, `x = 640 - width`), which is only safe because a Flash stage has no
 * notch or home bar. See `layout()`.
 */
/*
 * Was 8. T197 asked for the minimap tighter into the corner; 2 leaves it clear
 * of the very edge without the gap reading as a deliberate inset. The
 * safe-area inset is added on top of this inside `minimapAnchor`, so a
 * notched phone still keeps the map out from under the rounded corner.
 */
const MINIMAP_MARGIN = 2;

/**
 * How much room the DOM HUD's bottom row needs, in **CSS pixels**.
 *
 * The panel is a canvas object in world units; the HUD is DOM laid out in CSS
 * pixels, and the two scales differ by the camera zoom. So this is stated in
 * the HUD's own unit and converted at the draw, rather than being a world-unit
 * fudge that only clears the row at one window size.
 *
 * ── Was 96, and that is why the panel would not move ─────────────
 * 96 was measured against `.hud__row--bottom`: a full-width row carrying the
 * Menu button and the audio toggles, reported at `top` 89 CSS px above the
 * canvas bottom at 1280x800.
 *
 * **T194 deleted that row.** The bottom edge is now `.hud__bottom`, a
 * `1fr auto 1fr` grid with the weapon hotbar in the middle track and nothing
 * at all in the right one — which is where the minimap sits. So the panel was
 * being held 96 CSS px clear of furniture that is not there, and T197's
 * `MINIMAP_MARGIN` change from 8 to 2 moved it by 6 world units against that,
 * which is why it read as not having moved.
 *
 * 8 is what remains: enough that the panel is not flush against the canvas
 * edge, and small enough to sit in the corner. The *horizontal* clearance is
 * unchanged and needs no term — the hotbar is centred, and the driven check in
 * `minimapcorner.mjs` measures the gap between the two rather than assuming it.
 *
 * The AS3 needs no equivalent — its HUD was a band *below* the camera, so
 * nothing could overlap the panel.
 */
const HUD_BOTTOM_CLEARANCE_CSS = 8;
/** Tutorial panels sit above everything in the world. */
const TUTORIAL_DEPTH = 40;
/** `WarningTimedBomb` frames: 1 ordinary, 2 boss. */
const BOMB_MARKER_FRAMES = [370, 371] as const;

/**
 * `IndicatorIce` (symbol 1190) frames 1-6, in order.
 *
 * All six were extracted, synced and registered long before anything drew
 * them — `manifest.ts` has carried `unit-1184` through `unit-1189` since the
 * indicator pass. The gap was the render, not the pipeline.
 */
const ICE_BLOCK_FRAMES = [1184, 1185, 1186, 1187, 1188, 1189] as const;

/**
 * The authored size a block is drawn at, `[width, height]`, ordinary and boss.
 *
 * One size per tier rather than per frame: the three frames within a tier are
 * within a few units of each other, and the AS3 scales the *clip*, whose box
 * is one size for all of its frames. Using each frame's own SVG box would make
 * the ice change size when the frame changed, which the original cannot do.
 */
const ICE_BLOCK_ART = [
  [136, 144.5],
  [131.5, 121.75],
] as const;
/** `IndicatorMedic`'s single frame. */
const MEDIC_RING_SHAPE = 1182;
/** Coins sit under the tank and particles, above the ground. */
const MONEY_DEPTH = 6;

/**
 * The money badge — T218, restyled as an actual coin in T222.
 *
 * It was a dark plate disc with a green rim and a green figure, borrowing the
 * HUD's colours so the drop, the counter and the shop price were one currency.
 * That reasoning was about the *UI*, and the drop is not UI — it is an object
 * lying on the floor of the arena. A dark disc on a dark floor with a thin rim
 * around it read as a token rather than as money.
 *
 * So: gold, filled, no rim, and near-black ink.
 *
 *   fill vs the arena floor   10.9 : 1   — the disc itself has to be spotted
 *   ink vs fill               11.8 : 1   — the figure has to be read
 *
 * The rim went for a second reason beyond taste: it was `size * 0.07` on a
 * disc as small as ten units, so it ate the space the digits needed on exactly
 * the denominations that had the least of it.
 *
 * Nothing here restates a CSS custom property any more — that was the reason
 * `A38`-style drift was a risk, and the coin no longer shares a value with the
 * stylesheet. `layerDepths.test.ts` now pins the *properties* instead: that
 * the fill is a yellow, that the contrast holds, and that no rim is drawn.
 */
const MONEY_BADGE_FILL = 0xffc61a;
const MONEY_BADGE_ALPHA = 1;
const MONEY_BADGE_TEXT = '#1a1205';
/**
 * AS3 frames between poison puffs. `poisonParticleTimerMax` is 3 (`:3366`), and
 * the timer is set to it on the frame that puffs and counted down on the next
 * three, so a puff comes every fourth.
 */
const POISON_PUFF_PERIOD = 4;
/** `:6420` — every tenth frame of a poison tick shows a `DamageAddict` healing. */
const HEAL_CUE_INTERVAL_MS = 10 * (1000 / 30);
/** Just above the ground tile, below anything that moves. */
const PROP_DEPTH = 0.5;

/** Crazy Cheese — `:4215`, `:4217`, `:4225`. None of the three scale with level. */
const CHEESE_RADIUS = 7;
const CHEESE_SPEED = 20;
const CHEESE_MUZZLE_OFFSET = 16;
/** `grenade.radius = 3` — `PartGameArea.as:4041`, fixed at every level. */
const GRENADE_RADIUS = 3;
/**
 * Magic Bunny's round — `:4236-4238`, `:4245`.
 *
 * Speed 10 and a `16 + width/2` muzzle, against the Magic Cannon's 14 and
 * `12 + width/2`. Same mechanic, different numbers at every one of them.
 */
const CHAIN_RADIUS = 8;
const CHAIN_SPEED = 10;
const CHAIN_MUZZLE_OFFSET = 16;
/** Traps sit below it — `enemyTrapLayer` against `enemyBulletLayer`. */
const ENEMY_TRAP_DEPTH = 10;

/**
 * Slices per margin strip.
 *
 * Phaser's Graphics has no gradient fill, so the fade is drawn as bands. 24 is
 * past the point where banding is visible at these widths (35 design units on
 * 16:9 is under 1.5 units per band) and is still only 24 fillRect calls on a
 * layer that is redrawn on resize, not per frame.
 */
const OUT_OF_BOUNDS_BANDS = 24;

/** Margin treatments, for judging them against each other in DEV. */
const MARGIN_STYLES = ['gradient', 'none', 'flat'] as const;
type MarginStyle = (typeof MARGIN_STYLES)[number];

/**
 * Levels the room-fill zoom prototype is enabled on, as `world-level`.
 *
 * 1-1 is the deliberate choice: at 640x400 it is both the narrowest and the
 * shortest room in the game, so it shows the largest change and is the worst
 * case for anything that breaks. It is also `Normal` mode with ten Basic
 * enemies, so a failure is legible rather than tangled in Flag or Boss rules.
 *
 * DEV-only and explicitly listed rather than applied by a rule, so the other
 * 404 levels are untouched while this is being judged.
 */
const ROOM_FILL_PROTOTYPE_LEVELS: ReadonlySet<string> = new Set(['1-1']);

function roomFillEnabled(world: number, level: number): boolean {
  return import.meta.env.DEV && ROOM_FILL_PROTOTYPE_LEVELS.has(`${world}-${level}`);
}


/**
 * Placeholder magazine size for the HUD's ammo readout.
 *
 * The AS3 has no magazines — weapons gate on `reloadTime`, not a round count —
 * so there is nothing real to report yet. It matters only that it stays
 * **above zero**: `AmmoReadout` in Hud.tsx returns null on `capacity <= 0`, so
 * emitting a zero capacity unmounts the whole readout, taking the weapon name
 * with it. Both emit sites must use this.
 */

/**
 * Frames of freeze a flame burns off instead of dealing damage
 * (`PartGameArea.as:5924`).
 */
const FIRE_THAW_FRAMES = 15;

/**
 * Fallback when a launch supplies no difficulty.
 *
 * `ui:start-game` requires one, so in practice every launch names it; this
 * covers `scene.start(Gameplay)` calls that bypass the event (`ui:goto`, and a
 * restart before `init` has run). It is the same value `difficultyOption`
 * defaults to, so a run that lands here plays and banks exactly as an unset
 * preference would.
 */
const FALLBACK_DIFFICULTY: Difficulty = DEFAULT_DIFFICULTY;

/**
 * DEV-AID: the equipped secondary, from `?secondary=<name>`.
 *
 * Guarded by the same `import.meta.env.DEV` gate as every other dev affordance,
 * so production builds strip it with the rest. Returns null in production, on a
 * missing parameter, and on a name no spec claims — an unrecognised name falls
 * through to the loadout rather than disabling the secondary, because a silent
 * "no weapon" is the failure mode this exists to detect.
 */
function withOwnedSecondary(state: UpgradeState, name: string): UpgradeState {
  const spec = getSecondary(name);
  const upgrade = spec ? findUpgradeById(spec.upgradeId) : undefined;
  if (!upgrade) return state;
  const secondary = [...state.secondary];
  secondary[upgrade.index] = Math.max(secondary[upgrade.index], MAX_UPGRADE_LEVEL);
  return { ...state, secondary };
}

/**
 * DEV-AID: the equipped primary, from `?primary=<name>`.
 *
 * The exact counterpart of `?secondary=`, and it exists for the same reason
 * one level up. Ten sound names — the eight per-weapon fire sounds plus
 * `BorderTiny` and `BorderBig` — were reported as "not fired" by the coverage
 * sweep purely because the Cannon is what a fresh profile equips and nothing
 * could switch it. That is an *unexercised* path being read as an unwired one,
 * which is the exact misreading the sweep exists to prevent.
 *
 * Like its sibling it grants ownership as well as equipping: a primary the
 * profile does not own resolves to null stats and simply never fires, which
 * photographs and measures identically to a broken weapon.
 */
function devPrimaryOverride(): string | null {
  if (!import.meta.env.DEV) return null;
  if (typeof window === 'undefined') return null;
  const name = new URLSearchParams(window.location.search).get('primary');
  return name && getWeapon(name) ? name : null;
}

/**
 * DEV-AID: force two bosses together at a world point, from `?bosspair=x,y`.
 *
 * Boss-on-boss contact needs **two live bosses touching**, and twenty-five
 * levels carry two or more -- but they converge on the tank, so a natural
 * collision happens where the fight is and not where you want to watch it.
 *
 * **This was written to exercise the `BossCollision` audibility gate, which
 * no longer exists** (T266, the sound is gone). It is kept because what it
 * really does is stage a boss pair on demand, and since T263 the pair has
 * *physics* worth watching -- mass-weighted depenetration is far easier to
 * judge on a pair you placed than on one you had to chase.
 *
 * This moves the first two live bosses on top of each other at a chosen point,
 * once. Nothing else about them changes: they keep their stats, their steering
 * and their radii, so the collision that follows is the ordinary rule running
 * on an ordinary pair. Placing them is the whole affordance — the physics is
 * not simulated or faked.
 */
function devBossPair(): { x: number; y: number } | null {
  if (!import.meta.env.DEV) return null;
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('bosspair');
  if (!raw) return null;
  const [x, y] = raw.split(',').map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * DEV-AID: turn enemy-enemy separation off, from `?separation=0`.
 *
 * The A/B for `npm run look -- --separation`. Measuring "before" against an
 * older commit would compare two builds and two runs; this compares one build
 * against itself with a single flag moved, which is the only way the pairwise
 * numbers mean anything.
 *
 * Reads as "on unless explicitly disabled", so no production path can lose the
 * subsystem by omission.
 */
function devSeparationEnabled(): boolean {
  if (!import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return true;
  return new URLSearchParams(window.location.search).get('separation') !== '0';
}

/**
 * DEV-AID: hold the muzzle flare on screen, from `?flarehold=<frames>`.
 *
 * **The flare's lifetime is 2 frames** — `particles.ts`, from the AS3's own
 * preset — which is about 33ms at 60fps. A CDP screenshot round-trip is nearer
 * 200ms, so photographing one at full speed is a coin flip that loses most of
 * the time: three orderings of poll-and-shoot were tried in T121 and each
 * either missed the frame or sampled more coarsely than the flare is long.
 * Throttling the page did not help either, because particles age **per frame**
 * rather than per millisecond.
 *
 * So the harness lengthens it. **Duration is the only thing this changes** —
 * position is `tank + bearing * barrelReach` and the anchor is a sprite origin,
 * neither of which has a time term, so a held flare sits exactly where a
 * 2-frame one sits. What a `?flarehold=` frame proves is *where* the flare is,
 * never *how long* it lasts; a screenshot was never evidence of the latter.
 *
 * Returns 0 outside DEV, and 0 without the parameter, so no production path
 * passes anything but the preset's own lifetime.
 */
function devFlareHold(): number {
  if (!import.meta.env.DEV) return 0;
  if (typeof window === 'undefined') return 0;
  const raw = new URLSearchParams(window.location.search).get('flarehold');
  const frames = raw === null ? 0 : Number.parseInt(raw, 10);
  return Number.isFinite(frames) && frames > 0 ? Math.min(frames, 600) : 0;
}

/**
 * DEV-AID: force the tutorial on, from `?tutorial=1`.
 *
 * The switch lives in the options store and defaults on only for a genuinely
 * first run (`SaveManager.as:820`), so a browser that has ever loaded this
 * game has it off and there is no options screen yet to turn it back on. This
 * is the only route an observer has to the subsystem — the same gap
 * `?secondary=` fills for weapons two through twelve.
 */
function devTutorialOverride(): boolean {
  if (!import.meta.env.DEV) return false;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('tutorial') === '1';
}

/**
 * DEV-AID: `?countdown=0` reproduces the **pre-T67** state for comparison.
 *
 * Not "skip the countdown" — that is what `PartInterface.as:288` does, and it
 * sets the flag *true*. This holds it permanently **false**, which is where the
 * port sat while the countdown was unported: `countDownDone` was declared,
 * read by `spawnPlacement`, and never written.
 *
 * It exists so `npm run look -- --countdown` can drive the same seeded level
 * either side of the change in one run. Without it the "before" case is only
 * reachable by checking out an older commit, and a frame compared across two
 * builds is the trap the audit already records.
 */
function devCountdownHeld(): boolean {
  if (!import.meta.env.DEV) return false;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('countdown') === '0';
}

function devSecondaryOverride(): string | null {
  if (!import.meta.env.DEV) return null;
  if (typeof window === 'undefined') return null;
  const name = new URLSearchParams(window.location.search).get('secondary');
  return name && getSecondary(name) ? name : null;
}

/** DEV-AID: top-up amount, so the shop can be exercised without grinding levels. */
const DEV_MONEY_GRANT = 5000;

/** Stand-in size for the flag; the extracted art is not among the assets. */
const FLAG_RADIUS = 14;
/** `ItemFlag` — sprite 1360 places this single shape. */
const FLAG_SHAPE = 1359;
/** `WarningEnemy` — sprite 376 places this single shape. */
const WARNING_SHAPE = 375;
/** `375.svg`'s authored size. */
const WARNING_ART_SIZE = 75;
/** `1359.svg`'s authored size. Separate from `FLAG_RADIUS`, which is pickup range. */
const FLAG_ART_SIZE = 33;

interface GameplayData {
  world?: number;
  level?: number;
  /**
   * See `ui:start-game`. Decides which of the three progress slots the result
   * is written to, how enemy stats scale, and whether enemies lead the tank.
   */
  difficulty?: Difficulty;
  /** See `ui:start-game` — a run that must not reach the player's save. */
  sandbox?: boolean;
  /** See `ui:start-game` — honoured only alongside `sandbox`. */
  equipped?: boolean;
}

export class GameplayScene extends Phaser.Scene {
  private player!: PlayerTank;
  private ground!: Phaser.GameObjects.TileSprite;
  /** Texture phase correction so the padded ground still lines up with the room. */
  private groundOffset = { x: 0, y: 0 };
  /** Dimming over the padded margin — see `outOfBoundsRects`. */
  private outOfBounds!: Phaser.GameObjects.Graphics;
  /** Which treatment the margin is drawn with. Cycled by G in DEV. */
  private marginStyle: MarginStyle = 'gradient';
  private hudText!: Phaser.GameObjects.Text;
  private crosshair!: Phaser.GameObjects.Image;

  /**
   * The minimap panel — `PartInterface.drawMinimap`.
   *
   * One `Graphics` redrawn each frame, as the AS3 redraws its `Sprite`: the
   * contents are every enemy's position, so there is nothing to cache.
   */
  private minimap!: Phaser.GameObjects.Graphics;

  /** The panel's clip rectangle — the AS3's `minimapMask` (`:286`). */
  private minimapMaskShape!: Phaser.GameObjects.Graphics;

  /**
   * DEV-AID: cake impacts and cake bursts, for T216.
   *
   * Two counters rather than one, because they answer different questions and
   * only the *pair* is diagnostic: equal and non-zero means the burst fires on
   * every impact (the bug); impacts with no bursts means the kill gate never
   * opens; impacts exceeding bursts is the rule working.
   */
  private cakeImpacts = 0;
  private cakeBursts = 0;

  /**
   * DEV-AID: the last impact burst, for T220.
   *
   * Every claim about the impact burst is a wiring claim, and `impactCue.ts`
   * is pure — its tests cannot see whether the scene calls it, with what, or
   * for which round. Three things are unreadable from outside without this:
   * that a hit on an enemy produces a burst at all, that the burst sits on the
   * enemy's **rim** rather than at the round's own position, and that the
   * classes the AS3 gives nothing (`BulletFire`, `BulletPenetrate`) really
   * spawn nothing when they land.
   */
  private lastImpact: {
    bulletClass: string;
    spawns: number;
    /** Distance from the enemy's centre to the burst — should be its radius. */
    offset: number;
    radius: number;
  } | null = null;

  /** DEV-AID: fills painted by the last `drawMinimap`, for `__arena`. */
  private minimapFills = 0;

  /**
   * Edge-of-screen markers — `PartInterface.handleEnemyMarkers` / `markTheFlag`.
   *
   * A pool, grown to the number of off-screen enemies and hidden rather than
   * destroyed when the count drops, as the AS3 grows and shrinks
   * `markerEnemyArray`. The flag has exactly one, which the AS3 adds to and
   * removes from the stage; here it is one sprite toggled by `setVisible`.
   */
  private enemyMarkers: Phaser.GameObjects.Image[] = [];
  private flagMarkerSprite!: Phaser.GameObjects.Image;
  /** Frames since the countdown ended — drives the flag marker's pulse. */
  private markerFrames = 0;

  /**
   * `ScreenOptions.optionCrosshairOn` for this profile, read once at create.
   *
   * A field rather than a per-frame `readGameplayOptions` because that call
   * reaches the save store; the options screen is not reachable without
   * leaving this scene, which rebuilds it.
   */
  private crosshairEnabled = false;

  /**
   * The frame-rate meter, or null when the readout is switched off.
   *
   * **Null is what makes this free when unused.** With no meter there is no
   * per-frame arithmetic and no event on the bus, so a diagnostic added to
   * chase a stutter cannot itself become one. Read once at create, like
   * `crosshairEnabled` and for the same reason — the options screen cannot be
   * reached without leaving this scene.
   */
  private fpsMeter: FpsMeter | null = null;

  /** The on-screen sticks and button. Idle unless `ui/TouchControls` is up. */
  private touch: TouchInput = createTouchInput();

  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private wasd: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key> | null = null;
  /** The mouseless primary trigger, E. */
  private fireKey: Phaser.Input.Keyboard.Key | null = null;

  /**
   * Whether each trigger is held, read from Phaser's `Key` like the movement
   * keys and not from flags of our own.
   *
   * They used to be booleans set on `keydown-*` and cleared on `keyup-*`. A
   * paused scene is sent neither, so letting go during a pause was never seen
   * and the tank came back firing by itself. Phaser resets every `Key` when the
   * scene pauses and when the window loses focus, which is why movement never
   * had the fault. A key still held afterwards takes effect again at its next
   * auto-repeat.
   */
  private get firePressed(): boolean {
    return (this.fireKey?.isDown ?? false) || this.touch.firing;
  }

  /** Space, which `createCursorKeys` already owns a `Key` for. */
  private get secondaryPressed(): boolean {
    return (this.cursors?.space.isDown ?? false) || this.touch.secondary;
  }

  private currency = 0;
  /**
   * Which primary slot is in hand — `ScreenGame.currentWeapon`.
   *
   * Derived at level start and toggled by Q; never read from the save, which
   * only stores the slot *contents*.
   */
  private currentSlot: 1 | 2 = 1;
  /**
   * The per-level achievement flags — `PartGameArea`'s `temp*` statics.
   *
   * Reset at level start. Three begin **true** and are cleared by doing
   * something, so a level the player walks away from must not bank them:
   * quitting uses `createQuitFlags`, a different starting point.
   */
  private levelFlags: LevelAchievementFlags = createLevelFlags();

  /**
   * The opening countdown — `PartInterface.countDownFunction` (`:702`).
   *
   * Ticked every frame and mirrored onto `wave.countDownDone`, which is what
   * both consumers read: the update partition in `waves/countdownGate.ts` and
   * the placement rule in `waves/spawnPlacement.ts`.
   *
   * Replaced per level in `startWave`, so a retry gets a fresh one.
   */
  private countdown: CountdownState = createCountdown(true);

  /**
   * `this.time.now` at the **first update** after a wave starts — not at
   * `startWave`, which runs inside `create()`.
   *
   * Only the spawn recorder uses it. Stamping it in `startWave` made the
   * instrument lie: `create()`'s tail (prop layout, texture generation) takes
   * roughly two seconds on this level, during which the clock advances and the
   * countdown does not, because `update` is not running yet. A spawn logged at
   * "4514ms" then read as "the countdown lasted 4.5 seconds" when the countdown
   * had correctly taken 2000ms of update time.
   *
   * Zero means "not stamped yet"; the Phaser clock is never 0 after boot.
   */
  private levelStartedAtMs = 0;
  /** The Shield secondary's window — `PartGameArea.shieldOn`/`shieldTimer`. */
  private shield: ShieldState = createShieldState();
  /** The shield ring, parented to nothing — it follows the tank each frame. */
  private shieldSprite: Phaser.GameObjects.Image | null = null;
  /** Progress through , in frames at the SWF 30fps. */
  private shieldFrame = 0;
  /** Thrown grenades in flight, with their sprites and blast payloads. */
  private grenades: Array<{
    state: GrenadeState;
    sprite: Phaser.GameObjects.Image;
    blast: Omit<ExplosionSpec, 'x' | 'y'>;
  }> = [];
  /** Balls in flight, laying a trail every frame — `:1784`. */
  private balls: Array<{
    state: BallState;
    sprite: Phaser.GameObjects.Image;
    /**
     * World units travelled since the last trail patch.
     *
     * Seeded at exactly `BALL_TRAIL_SPACING` so the first check is due and the
     * trail begins at the muzzle, which is where `:1784` puts it. **Not
     * `Infinity`**: that made `carry` NaN and every later check reported due,
     * reverting the trail to one patch per frame. `trailDue` guards it now as
     * well, but seeding with a real number means the guard is a backstop rather
     * than the mechanism.
     */
    trailSince: number;
  }> = [];
  /** Ground hazards left by those balls, with the sprite drawn for each. */
  private hazards: Array<{
    hazard: GroundHazard;
    sprite: Phaser.GameObjects.Image;
  }> = [];
  /**
   * `PartGameArea.iceTrailID` — bumped once per Ice Ball throw (`:4179`).
   *
   * Scene-scoped rather than per-ball on purpose; the whole dedup rule depends
   * on it being read live. `groundHazard.ts` explains why at length.
   */
  private iceTrailId = 0;
  /**
   * Enemies the beam is on this frame — `collidingWithLaser` (`:4507`, `:5574`).
   *
   * Rebuilt by `fireLaser` and cleared each frame, because the AS3 resets it per
   * enemy inside the loop that sets it. Storing it on the enemy would make a
   * same-frame flag look like a status effect, which is the mistake `onLava`
   * and `onFire` are documented against.
   *
   * Enemies, not indices: the array is spliced on every death, and one between
   * the shot and the sweep moved the flag onto a neighbour.
   */
  private laserTouched: Set<Enemy> = new Set();
  /** What the last banked level earned — newly won achievements and enemies. */
  private banking: LevelBankingResult | null = null;
  /** Which level is being played — set from LevelSelect via scene data. */
  private world = 1;
  private level = 1;
  /** The difficulty this run is being played on — see `ui:start-game`. */
  private difficulty: Difficulty = FALLBACK_DIFFICULTY;

  /**
   * A sandbox run persists nothing — see `ui:start-game`.
   *
   * Set for every level reached through a dev affordance. It is the one guard
   * that keeps development play off the real save, so it sits on the single
   * block that writes rather than being spread across the individual writers.
   */
  private sandbox = false;

  /** Dev: arrive fully upgraded. Only honoured on a sandbox run. */
  private equipped = false;
  private teardown: Array<() => void> = [];

  /**
   * Enemies spawned from the real level tables. Only the spawn path and base
   * steering are ported — see Enemy.ts for what deliberately is not.
   */
  private enemies: Enemy[] = [];

  /** Wave pacing and the draw-without-replacement pool. */
  private wave: WaveState | null = null;
  private levelSpec: LevelSpec | null = null;

  /**
   * This level's room, in design units — `LevelSpec.roomWidth`/`roomHeight`.
   *
   * Set by `resolveLevelSpec()` before anything that sizes the world, and read
   * everywhere the arena's extent matters: physics bounds, the ground tile,
   * camera bounds, spawn placement, bullet culling and pickup scatter.
   */
  private roomWidth: number = FALLBACK_ROOM.width;
  private roomHeight: number = FALLBACK_ROOM.height;

  /** Pending spawn warnings and their on-screen markers, kept in step. */
  private warnings: Warning[] = [];
  private warningMarkers = new Map<Warning, Phaser.GameObjects.Image>();
  /** Deterministic per-level, so a run is reproducible. */
  private spawnRng!: Phaser.Math.RandomDataGenerator;

  /** The player's persistent upgrades and loadout. */
  private profile!: PlayerProfile;

  /** Guards against banking the same level's takings on every frame. */
  private banked = false;

  /**
   * Blasts left by dying enemies, flushed once per frame.
   *
   * Never spawned from `removeEnemy` itself: a death blast can kill another
   * Exploding enemy, so doing it inline would recurse through the removal
   * path and re-enter its once-per-enemy guard. Same deferral the attached
   * bomb blasts use.
   */
  private pendingDeathBlasts: ExplosionSpec[] = [];
  /**
   * Loose coins — `moneyArray`. Read by `moneyOnFloor`, which is what
   * `levelDoneFunction` (`:667`) waits on before the results screen.
   */
  private coins: Coin[] = [];
  private coinSprites: Phaser.GameObjects.Container[] = [];

  /**
   * Bomb markers, pooled — `enemyIndicatorArray` (`:2500`).
   *
   * The AS3 grows and shrinks the pool to match how many enemies carry a bomb,
   * rather than owning one per enemy. Reproduced because it is what makes the
   * markers independent of enemy lifetime: an enemy that dies mid-fuse simply
   * stops being counted.
   */
  private bombMarkers: Phaser.GameObjects.Image[] = [];

  /** Heal rings, one per living medic — `medicIndicatorArray` (`:2283`). */
  private medicRings = new Map<Enemy, Phaser.GameObjects.Image>();

  /**
   * The ice block on each frozen enemy — `iceIndicatorLayer` (`:5883`).
   *
   * Keyed by the enemy exactly as `medicRings` is, and for the same reason:
   * the block belongs to one enemy for the life of one freeze, and a pool
   * handed out per frame would re-roll its frame and rotation every tick.
   * `:5888` is explicit that a re-freeze reuses the existing block and only
   * resets its alpha — the ice does not visibly change shape when a second
   * icicle lands.
   */
  private iceBlocks = new Map<Enemy, Phaser.GameObjects.Image>();
  /**
   * Boss life indicators — `PartInterface.lifeIndicatorArray` (`:128`).
   *
   * One disc plus its mask per boss, keyed by the enemy exactly as `medicRings`
   * is. The AS3 keeps two parallel arrays (`enemiesHavingIndicators`,
   * `enemiesNeedingIndicators`) and splices them; a Map is the same
   * relationship without the bookkeeping that made `:986-992` splice while
   * iterating.
   */
  private bossLifeRings = new Map<
    Enemy,
    { disc: Phaser.GameObjects.Image; mask: Phaser.GameObjects.Graphics }
  >();

  /** The tutorial step on screen, its timers, and its fade. */
  private tutorialStep: ActiveStep | null = null;
  /**
   * `tank.damageIndicator` — frames left on the red hit flash.
   *
   * A counter rather than a boolean: the tint fades across it. See
   * `player/damageIndicator.ts`.
   */
  private damageIndicator = 0;

  private tutorialSprites: Phaser.GameObjects.Image[] = [];
  /** Per-part offsets, parallel to `tutorialSprites`. */
  private tutorialParts: readonly TutorialPart[] = [];
  private tutorialAlpha = 0;
  private tutorialJitter = createJitterState();
  /** AS3 frames elapsed this tick, for the jitter's 30 Hz re-roll. */
  private tutorialFrames = 0;
  /** Any movement key this frame — `Main.up || down || left || right`. */
  private tutorialMovementHeld = false;
  /** Flags the level began with, so `flagsTaken` is a difference. */
  private flagsAtStart = 0;
  private tutorialFading: 'in' | 'out' = 'in';

  /** Live particles, and a sprite pool indexed alongside them. */
  private particles: Particle[] = [];
  private particleSprites: Phaser.GameObjects.Image[] = [];

  /**
   * Last wave figures published, so the per-frame refresh only emits on change.
   *
   * The counter used to be pushed from three places, none of which was the
   * spawn path — so it only moved when something died and read stale while
   * enemies were arriving.
   */
  private lastWaveSignature = '';

  /**
   * The live flag on a Flag level, and its marker.
   *
   * Exactly one exists at a time — `handleFlag` respawns as soon as the last
   * is taken, until `flagsLeft` reaches zero. Null on every other mode.
   */
  private flag: FlagState | null = null;
  private flagMarker: Phaser.GameObjects.Image | null = null;

  /**
   * Bullets fired *at* the tank — `PartGameArea.enemyBulletArray`.
   *
   * Kept separate from `this.bullets`: they collide with the tank rather than
   * with enemies, and nothing the player fires interacts with them yet
   * (`reflected` is not ported).
   */
  private enemyBullets: Array<{
    state: EnemyBulletState;
    sprite: Phaser.GameObjects.Image;
    /** Degrees per frame it may turn, or null when it flies straight. */
    turnRate: number | null;
    /** The grappler that fired this hook, or null for every other bullet. */
    hookOwner: Enemy | null;
    /** AS3 class name, for the Shield's Trap exemption — see `isReflectable`. */
    bulletClass: string;
    /**
     * The firing enemy's `shootType`, kept so a reflection can select frame 2
     * (`:1600`) without looking back at an enemy that may already be dead.
     */
    shootType: string | undefined;
  }> =
    [];

  /**
   * The balance the level opened on.
   *
   * Takings are committed **only** when a level finishes — win or lose. Quit
   * partway and everything earned since is forfeit, because the profile is
   * never written. That is deliberate, and this field makes it explicit rather
   * than an accident of where `save()` happens to be called: the shutdown
   * handler restores the HUD to this figure so a forfeited balance is not left
   * on screen.
   *
   * Any new save site must respect it. Persisting mid-level — on pause, say —
   * would silently turn quitting into a way to bank a level's earnings without
   * finishing it.
   */
  private openingBalance = 0;

  /** Weapon state. Only the Cannon is ported — see weapons/firing.ts. */
  private bullets: Bullet[] = [];
  private firing: FiringState = createFiringState();
  private upgrades: UpgradeState = createInitialUpgradeState();
  private weapon: WeaponSpec | undefined;
  private weaponStats: WeaponStats | null = null;
  private kills = 0;

  /**
   * Secondary weapon — a separate clock and trigger from the primary. Only
   * Mine is ported; see weapons/secondaries.ts.
   */
  private mines: Mine[] = [];
  private secondaryFiring: FiringState = createFiringState();
  private secondary: SecondarySpec | undefined;
  private secondaryStats: SecondaryStats | null = null;

  /** Scratch vector for the per-frame aim point, to avoid allocating each frame. */
  private readonly aimScratch = new Phaser.Math.Vector2();

  /** Win/lose state and the handover countdown. See waves/levelOutcome.ts. */
  private outcome: LevelOutcomeState = createLevelOutcome();

  /** Tank health and the post-knockback grace window. */
  private hp = TANK_MAX_HP;
  private pushedFrames = 0;

  constructor() {
    super(SceneKeys.Gameplay);
  }

  init(data: GameplayData): void {
    this.world = data.world ?? 1;
    this.level = data.level ?? 1;
    this.difficulty = data.difficulty ?? FALLBACK_DIFFICULTY;
    this.sandbox = data.sandbox === true;
    this.equipped = data.equipped === true;
    // Seeded from the profile below — the AS3 has one running `money` total,
    // not a per-level takings counter.
    this.currency = 0;
    this.teardown = [];
    this.enemies = [];
    this.warnings = [];
    this.warningMarkers = new Map();
    this.wave = null;
    this.levelSpec = null;
    this.bullets = [];
    this.firing = createFiringState();

    // Real upgrades and loadout, shared across scenes and persisted — not a
    // throwaway state rebuilt on every restart.
    this.profile = getPlayerProfile(this);

    // A dev jump can ask to arrive equipped, because the starting Cannon makes
    // a late level unreadable — 1-9's boss is 500 HP against 7 damage, so a
    // fresh tank needs 31s of perfect fire and reads as "the boss won't die".
    //
    // Gated on `sandbox` as well as `equipped`, deliberately: this replaces the
    // profile's upgrades for the run, and the only thing keeping that out of
    // the save is that a sandbox run never banks. Honouring `equipped` on its
    // own would hand a maxed profile straight to `bankLevelOutcome`.
    this.upgrades =
      this.sandbox && this.equipped
        ? maxedUpgradeState(this.profile.upgrades.money)
        : this.profile.upgrades;

    // `ScreenUpgrades.money` is a single running total that levels add to, so
    // the counter starts from what the player already has rather than at zero.
    // Starting at zero made banked money invisible: it persisted correctly and
    // the HUD showed 0 on every fresh level, which reads as "nothing saved".
    this.currency = this.upgrades.money;
    this.openingBalance = this.upgrades.money;

    // Re-derived from the slots, not read from the stored `primaryWeapon` —
    // `ScreenGame.as:460-469` picks slot 1 when it holds something and slot 2
    // otherwise, on every level start.
    //
    // The stored value cannot be trusted once an equip screen exists:
    // `ButtonEquipSlot` writes a slot and never touches `primaryWeapon`, so
    // equipping over slot 1 leaves it naming a weapon that is now in no slot.
    // Reading it would play the weapon the player just unequipped.
    this.currentSlot = resolveActiveSlot(this.profile.loadout);
    // `?primary=<name>` overrides the slot-derived choice — see
    // `devPrimaryOverride`. Ownership comes from the maxed-upgrade path below
    // rather than a separate grant, because primaries are upgrade-gated the
    // same way secondaries are.
    // The stored preference decides, exactly as `initAndLoadOptions` does — a
    // first run has never written the store, so `readGameplayOptions` returns
    // the defaults, where `tutorialOn` is **`false`** since T135 (divergence
    // `A13`; the AS3's own default is `true`). `withTutorialEnabled` keeps the
    // restore separate from the first-run decision and refuses to resurrect a
    // completed tutorial.
    this.profile.setTutorial(
      withTutorialEnabled(
        this.profile.tutorial,
        readGameplayOptions(getOptionsStore(this)).tutorialOn,
      ),
    );

    // DEV-AID: `?tutorial=1` still forces it on, for driving a *completed*
    // profile that the preference alone cannot re-enable.
    if (devTutorialOverride()) {
      this.profile.setTutorial({ ...this.profile.tutorial, on: true, completed: false });
    }

    const devPrimary = devPrimaryOverride();
    if (devPrimary) this.upgrades = maxedUpgradeState(this.upgrades.money);
    this.weapon = getWeapon(devPrimary ?? resolveActivePrimary(this.profile.loadout));
    this.weaponStats = this.weapon
      ? resolveWeaponStats(this.weapon, this.upgrades)
      : null;
    this.cursors = null;
    this.wasd = null;
    this.fireKey = null;
    this.touch = createTouchInput();
    this.kills = 0;
    this.mines = [];
    this.secondaryFiring = createFiringState();
    // From the loadout — `ScreenGame.secondaryWeapon`, which defaults to Mine.
    //
    // `?secondary=<name>` overrides it — see `devSecondaryOverride`, which
    // carries the tag. It exists so `npm run look` can drive all twelve without
    // going through the equip screen, because nothing else
    // reaches the equipped secondary: `equipped: true` maxes *upgrades* (making
    // every secondary owned) but never touches the loadout, no key cycles it,
    // and the save is not written until a level banks — so an observer had no
    // route to weapon 2 through 12 at all.
    //
    // Driving the equip screen instead would entangle the observation with
    // unported UI and make any failure ambiguous between weapon and menu;
    // constructing a save blind means guessing the `SaveField` encoding, and a
    // wrong guess produces exactly the silent false result this is for finding.
    const devSecondary = devSecondaryOverride();
    if (devSecondary) {
      // Equipping without owning produces a silent no-weapon: eleven of the
      // twelve start at level 0, `resolveSecondaryStats` returns null, and the
      // gate in `updateSecondary` never runs — so the weapon photographs as
      // "does not fire" for a reason that has nothing to do with the weapon.
      // That false result is precisely what this aid exists to detect, so the
      // aid grants ownership rather than being able to produce it.
      this.upgrades = withOwnedSecondary(this.upgrades, devSecondary);
    }
    this.secondary = getSecondary(devSecondary ?? this.profile.loadout.secondaryWeapon);
    this.secondaryStats = this.secondary
      ? resolveSecondaryStats(this.secondary, this.upgrades)
      : null;

    this.outcome = createLevelOutcome();
    this.banked = false;
    this.lastWaveSignature = '';
    this.flag = null;
    this.flagMarker = null;
    this.enemyBullets = [];
    this.pendingDeathBlasts = [];
    this.particles = [];
    this.particleSprites = [];
    this.coins = [];
    this.coinSprites = [];
    this.tutorialStep = null;
    this.bombMarkers = [];
    this.medicRings = new Map();
    this.iceBlocks = new Map();
    this.bossLifeRings = new Map();
    this.hp = TANK_MAX_HP;
    this.damageIndicator = 0;
    this.pushedFrames = 0;
    this.cakeImpacts = 0;
    this.cakeBursts = 0;
    // `resetTempVariables("LevelStart")` — three of these start true.
    this.levelFlags = createLevelFlags();
    this.banking = null;
    // `:2783-2787` — the shield does not survive a level.
    this.shield = createShieldState();
    this.shieldSprite = null;
    this.grenades = [];
    // Trail balls and the lava/ice they lay. `groundArray` is a field of
    // `PartGameArea` (`:84`), which the AS3 builds anew for every level; this
    // scene instance is reused, so a patch left on the floor went on burning
    // enemies in the next level with its sprite already destroyed.
    this.balls = [];
    this.hazards = [];
    this.laserTouched = new Set();
    this.tutorialSprites = [];
  }

  create(): void {
    const controller = getViewportController(this);
    if (controller) applyViewportToScene(this, controller.current);

    // Before anything below reads roomWidth/roomHeight.
    this.resolveLevelSpec();

    // After resolveLevelSpec, and only after: the fill zoom is derived from
    // `roomWidth`, which is the fallback until the spec lands. On 1-1 the
    // fallback is also 640, so calling it earlier produced the right number by
    // coincidence and would have been wrong on every other narrow level.
    this.applyRoomFillZoom();

    this.physics.world.setBounds(0, 0, this.roomWidth, this.roomHeight);

    // Real extracted bitmap, tiled across the room, chosen by the level's own
    // theme — nine tiles, one per world. See levels/groundTexture.ts for why
    // Desert draws a 1024 upscale and the other eight the 256 extraction.
    const ground = groundFor(this.levelSpec?.theme);
    this.ground = this.add
      .tileSprite(0, 0, this.roomWidth, this.roomHeight, ground.key)
      .setOrigin(0, 0)
      .setDepth(0);
    // setTileScale, not setScale: the sprite still spans the room, and this
    // changes how many design units one texture repeat covers.
    this.ground.setTileScale(ground.tileScale, ground.tileScale);
    this.spawnBackgroundProps();

    // Above the ground, below everything that moves. The margin is real world
    // the player cannot enter, so it is dimmed rather than left bright: with no
    // border art in the extraction, the change in brightness is the only thing
    // marking where the arena ends.
    this.outOfBounds = this.add.graphics().setDepth(0.5);

    const start = tankStartPosition(
      this.levelSpec?.mode ?? 'Normal',
      this.roomWidth,
      this.roomHeight,
    );
    this.player = new PlayerTank(
      this,
      start.x,
      start.y,
      this.roomWidth,
      this.roomHeight,
      this.upgrades,
      // `ScreenGame.setVisibleTankWeapon` — the turret's art is the equipped
      // primary's, from the first frame.
      this.weapon?.name,
    );

    this.startWave();

    // `ScreenGame.as:378` — `SoundManager.changeMusic = ScreenLevelSelect.levelMode`.
    // A direct assignment with no lookup table, because the five level-mode
    // track names *are* the five LevelMode values. Five of the eight tracks
    // (Normal, Flag, Tower, Defense, Boss) had no call site at all before this,
    // so only Menu, Win and Lose were ever requested.
    // `ScreenGame.as:378` — the track *is* the mode name. Routed through
    // `musicForMode` rather than passing the mode straight through: the
    // identity is a fact about the AS3 that should be checked, not an
    // assumption the code leans on. See `audio/musicCue.ts`.
    if (this.levelSpec) getSoundManager(this)?.setMusic(musicForMode(this.levelSpec.mode));

    this.setupCamera();
    this.setupInput();
    this.setupHud();

    const onResize = (): void => this.layout();
    GameEvents.on('viewport:changed', onResize);
    this.teardown.push(() => GameEvents.off('viewport:changed', onResize));

    this.teardown.push(
      GameEvents.subscribe('ui:goto', ({ key }) => {
        if (key === SceneKeys.Gameplay) {
          // Retry from the results overlay, or **Reset Level from the pause
          // panel** (`ButtonPause.as:97`). Both arrive here with the scene
          // paused — the results overlay pauses it at `:4819`, the pause panel
          // through `ui:pause` — and both want the same restart, so the
          // condition is "paused for either reason" rather than a second
          // branch that would drift from this one.
          if (this.outcome.finished || this.scene.isPaused()) {
            this.scene.resume();
            // `sandbox` rides along: retrying a dev run must not become a
            // real one.
            this.scene.restart({
              world: this.world,
              level: this.level,
              difficulty: this.difficulty,
              sandbox: this.sandbox,
              equipped: this.equipped,
            });
          }
          return;
        }
        this.scene.resume();
        this.scene.start(key);
      }),
      GameEvents.subscribe('ui:start-game', ({ world, level, difficulty, sandbox, equipped }) => {
        // "Next level" from the results overlay.
        //
        // Gameplay has to listen for this itself. MainMenuScene and
        // LevelSelectScene are the only other subscribers and both are torn
        // down while a level is running, so the event reached nobody: the
        // overlay had already dismissed itself and the scene was paused by
        // the completion handler, leaving no UI and no input path. It looked
        // like a freeze; it was an event with no live listener.
        this.scene.resume();
        // Sandbox is sticky across "Next level". The Hud emits this without a
        // sandbox flag — it has no way to know, and giving React the run's
        // provenance to hand back would be a longer wire than the rule
        // deserves. Falling back to the current run means a chain of levels
        // entered from a dev jump stays off the save for its whole length,
        // which is the only useful reading: the player did not legitimately
        // reach level N+1 either.
        this.scene.restart({
          world,
          level,
          difficulty,
          sandbox: sandbox ?? this.sandbox,
          equipped: equipped ?? this.equipped,
        });
      }),
      GameEvents.subscribe('ui:set-audio', (change) => {
        setAudioOption(this, change);
      }),
      GameEvents.subscribe('ui:touch-stick', ({ stick, x, y }) => {
        moveStick(this.touch, stick, { x, y });
      }),
      GameEvents.subscribe('ui:touch-special', ({ held }) => {
        this.touch.secondary = held;
      }),
      GameEvents.subscribe('ui:switch-weapon', () => this.cycleWeapon()),
      GameEvents.subscribe('ui:pause', ({ paused }) => {
        if (paused) this.scene.pause();
        else this.scene.resume();

        // `:2687` and `:2693` — the music pauses with the game. `musicPaused`
        // is the AS3's own flag and this port already carries it; nothing set
        // it until now, so the track played on over the pause panel.
        //
        // **It stops the music rather than suspending it.** `handleMusicChange`
        // tears the channels down when the flag is set (`SoundManager.as:947`),
        // so resuming restarts the track from the top. That is the original's
        // behaviour, not an approximation of it.
        //
        // The manager ticks on the game's `PRE_STEP`, not this scene's update,
        // so it keeps running while the scene is paused and the flag takes
        // effect immediately. A scene-driven tick would have left the music
        // playing until the moment the player resumed.
        const sound = getSoundManager(this);
        if (sound) sound.musicPaused = paused;

        // `PartInterface.as:428` — pausing puts the pointer back to
        // `MouseCursor.AUTO`, and `:799-802` restores the custom one on unpause
        // *if the option is on*. A paused scene stops updating, so without this
        // the sprite would sit frozen over the pause panel; the same rule
        // decides both, so they cannot drift apart.
        this.crosshair.setVisible(crosshairVisible({ enabled: this.crosshairEnabled, paused }));
      }),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.teardown) off();
      this.teardown = [];

      // Clear the readout on the way out, so the last sample this scene took
      // cannot sit on the HUD looking live while nothing is measuring. Sent
      // unconditionally: if the meter was off, the store already holds null
      // and this is a no-op.
      GameEvents.emit('perf:fps', null);

      /*
       * ── Un-pause the music on the way out ───────────────────────
       *
       * `musicPaused` is *this scene's* pause state, and it lives on a
       * `SoundManager` that outlives the scene — so quitting from the pause
       * panel left it true forever. `handleMusicChange` gates the whole
       * crossfade on `!musicPaused`, so every later `setMusic` was recorded
       * and never acted on: the lobby came back silent, the next level
       * started silent, and pressing ESC twice was the only way back, because
       * the un-pause is what cleared the flag.
       *
       * A scene that is going away is not paused. Clearing it here is the
       * statement of ownership: the flag belongs to a live GameplayScene and
       * to nothing else.
       */
      const sound = getSoundManager(this);
      if (sound) sound.musicPaused = false;
      // Abandoned partway: the takings are forfeit, so put the HUD back to the
      // balance actually held rather than leaving unbanked money on screen.
      if (!this.outcome.finished && this.currency !== this.openingBalance) {
        GameEvents.emit('currency:earned', { amount: 0, total: this.openingBalance });
      }
      GameEvents.emit('scene:shutdown', { key: SceneKeys.Gameplay });
    });

    publishAudioOptions(this);
    GameEvents.emit('scene:ready', { key: SceneKeys.Gameplay });
    // The player's actual balance, not zero. Emitting a hardcoded 0 here made
    // the HUD show 0 on every level start until the first coin corrected it,
    // which read as "the save did not load".
    GameEvents.emit('currency:earned', { amount: 0, total: this.currency });
    GameEvents.emit('player:damaged', {
      amount: 0,
      health: this.hp,
      maxHealth: TANK_MAX_HP,
    });
    this.emitWaveState();
    this.emitReloadBars();
  }

  /**
   * The two reload bars — `PartInterface.drawReloadBars` (`:746-778`).
   *
   * Emitted every frame rather than on a change, because both fills move
   * continuously while a cooldown drains; there is no discrete event to hang
   * them off. The rule itself is `weapons/reloadBars.ts` so it can be driven
   * without a scene.
   */
  private emitReloadBars(): void {
    GameEvents.emit('reload:changed', {
      primary: primaryBarFill({
        // `:750` reads `countDown > 0` — the *opening* countdown, not a reload.
        countdownRunning: !this.countdown.done,
        reloadTime: this.firing.reloadTime,
        reloadTimeMax: this.weaponStats?.reloadTimeMax ?? 0,
        weaponName: this.weapon?.name ?? 'Cannon',
      }),
      secondary: secondaryBarFill({
        reloadTime: this.secondaryFiring.reloadTime,
        reloadTimeMax: this.secondaryStats?.reloadTimeMax ?? 0,
      }),
      weapon: this.weapon?.name ?? 'Cannon',
      secondaryName: this.secondary?.name ?? null,
      // The weapon panel's other two icons — `WeaponInterface`'s `unused` and
      // `special` instances. The loadout is read live rather than latched at
      // create: `cycleWeapon` moves `currentSlot`, and the preview is the whole
      // point of the unused icon.
      equipped: this.profile.loadout.equippedWeapons,
      slot: this.currentSlot,
      // `:637` tests the cooldown itself. `secondaryFiring.reloadTime` is that
      // value; the fill above is a different question about the same clock.
      secondaryReady: this.secondaryFiring.reloadTime <= 0,
    });
  }

  override update(time: number, delta: number): void {
    /*
     * The frame-rate sample, taken before anything else this frame.
     *
     * **`rawDelta`, not the `delta` argument.** Phaser smooths the delta it
     * hands to `update` — it averages over `deltaHistory` (10 frames) and caps
     * it, with `smoothStep` on by default — which is right for physics and
     * exactly wrong here: smoothing is the operation that would hide the
     * single long frames this readout exists to find. `rawDelta` is documented
     * as having "no smoothing, capping, or averaging applied".
     */
    if (this.fpsMeter !== null) {
      const sample = recordFrame(this.fpsMeter, this.game.loop.rawDelta);
      // Only when a window closes — `recordFrame` returns null on every other
      // frame, which is what keeps this at four events a second.
      if (sample !== null) GameEvents.emit('perf:fps', sample);
    }

    const cursors = this.cursors;
    const wasd = this.wasd;
    const stick = stickDirections(this.touch.move);
    const input: PlayerInput = {
      up: (cursors?.up.isDown ?? false) || (wasd?.W.isDown ?? false) || stick.up,
      down: (cursors?.down.isDown ?? false) || (wasd?.S.isDown ?? false) || stick.down,
      left: (cursors?.left.isDown ?? false) || (wasd?.A.isDown ?? false) || stick.left,
      right: (cursors?.right.isDown ?? false) || (wasd?.D.isDown ?? false) || stick.right,
    };

    // `:2828` — any input at all ends the Idle achievement's run. Movement,
    // aiming and firing all count; the AS3 clears it on the same keyboard and
    // mouse state this reads.
    // `:2826-2828` — inside the countdown block, so input pressed *during* the
    // countdown does not clear `tempNothingPressed`. That matters: the Idle
    // achievement asks for a level cleared without touching anything, and the
    // AS3 deliberately does not count the two seconds before the player is
    // allowed to act.
    if (
      shouldRunDuringCountdown('inputActivity', this.countdown.done) &&
      endsIdleRun({
        moving: input.up || input.down || input.left || input.right,
        firing: this.firePressed,
        // The **button**, not the pointer's position: `Main.mouse` is a
        // button flag, so aiming has never voided IDLE. The rule takes no aim
        // parameter at all, which is what stops that changing by accident —
        // see `achievements/idleActivity.ts`.
        pointerDown: this.input.activePointer.isDown,
      })
    ) {
      this.levelFlags.nothingPressed = false;
    }

    // `Main.up || down || left || right` — the tutorial's Move exit reads only
    // the four direction keys, not firing or aiming, so it cannot be satisfied
    // by the input that satisfies AimShoot.
    this.tutorialMovementHeld = input.up || input.down || input.left || input.right;

    const aim = this.pointerWorldPoint();

    // On a loss the tank is gone, so it neither drives nor shoots. On a win it
    // keeps playing — the AS3 leaves the level running so remaining coins can
    // be collected before the results screen.
    const destroyed = this.outcome.result === 'lost';

    /**
     * `PartGameArea.as:2806` — `levelDone`, true from the moment a level
     * resolves until the screen changes.
     *
     * **Not the same thing as `outcome.finished`.** The AS3 has two stages and
     * so does this port: `levelDone` is set the instant the last enemy dies or
     * the tank is destroyed (`:2774`), and the screen changes only later —
     * after the loose money has been collected and a 15-frame timer has run
     * (`levelDoneFunction`, `:667`). The window between them is short, and it
     * is the only time the AS3's split behaviour is visible.
     *
     * `this.scene.pause()` still fires at `finished`, which is the right
     * place: it stands in for the AS3's `Main.changeScreen = "Status"`, and
     * the original does not draw its results screen over a live scene at all.
     * What was wrong was the window *before* that, where this port ran
     * everything and the AS3 runs about half.
     */
    const levelDone = this.outcome.result !== null;

    /**
     * `PartInterface.as:702` — the opening countdown, ticked before anything
     * reads `countDownDone` this frame.
     *
     * Mirrored onto the wave so the two consumers see one value: the update
     * partition below, and `spawnPlacement`, which switches from the
     * off-camera search to edge placement the moment this flips. Cues are
     * collected and dropped for now — the "3 / 2 / 1 / GO!" display and its
     * two beeps are a separate pass.
     */
    if (this.levelStartedAtMs === 0) this.levelStartedAtMs = time;

    if (!levelDone && !devCountdownHeld()) {
      const wasRunning = !this.countdown.done;
      const tick = tickCountdown(this.countdown, delta);
      this.countdown = tick.state;
      // Mirrored onto the wave because that is what `updateWave` hands to
      // `spawnPlacement`. The scene's own copy is the source of truth, so the
      // gate below still answers correctly before a wave exists.
      if (this.wave) this.wave.countDownDone = this.countdown.done;

      // `:726`, `:731`, `:736` are the same beep; `:741` is the second one on
      // "GO!". The cues come from `tickCountdown` rather than being re-derived
      // from the frame count, so a stalled frame cannot swallow one.
      for (const cue of tick.cues) {
        getSoundManager(this)?.queue(cue === 'GO' ? 'CountDownBeep2' : 'CountDownBeep1');
      }
      if (wasRunning) this.publishCountdown();
    }
    const countDownDone = this.countdown.done;

    if (!destroyed && shouldRun('tankDrive', levelDone)) {
      // `:2808` — moveTank, tankAttack and handleTankShield all sit inside the
      // countdown block, so the player cannot drive, fire or shield until GO!.
      // `updateSecondary` carries the shield, the mines and the ground
      // hazards, which are the same side of the same gate (`:2814`, `:2815`,
      // `:2821`).
      if (shouldRunDuringCountdown('tankDrive', countDownDone)) {
        // Tower fixes the tank in place — PartGameArea.as:2816 skips moveTank
        // and calls tankAttack on the next line, so aiming and firing continue.
        this.player.drive(
          input,
          delta,
          tankIsMobile(this.levelSpec?.mode),
          // `Tank.as:225-236` counts the timer down; `:103` and `:162` are what
          // it gates. `pushedFrames` is already set to 20 on a boss contact and
          // decremented each frame — it just never reached the movement.
          this.pushedFrames > 0,
        );

        this.updateFiring(delta);
        this.updateSecondary(delta);
      }

      // **Outside the countdown gate, deliberately.** Contact damage rides
      // `handleEnemies` (`:2833`), which sits *below* the block that closes at
      // `:2830`. So an enemy that reaches the tank during the countdown still
      // hurts it, even though the tank can neither move nor raise its shield.
      // Faithful, and the reason `countdownGate.ts` pins enemy fire against
      // `tankShield` rather than assuming the whole player half stops.
      this.updateContactDamage(delta);
    }

    // The crosshair is not in the AS3's gated list — the mouse cursor plainly
    // keeps moving during the countdown. Kept outside so aiming still reads as
    // live while firing is held.
    //
    // **Visibility is the option's, not a literal.** `ScreenGame.as:352` only
    // installs the custom cursor `if(ScreenOptions.optionCrosshairOn)`; this
    // line read `setVisible(true)` until T140, which is why the preference did
    // nothing at all.
    if (!destroyed && shouldRun('tankDrive', levelDone) && aim) {
      this.crosshair
        .setPosition(aim.x, aim.y)
        .setVisible(crosshairVisible({ enabled: this.crosshairEnabled, paused: false }));
    }

    // **The turret belongs out here with the crosshair, for the same reason.**
    // `Tank.as` aims it from the tank clip's own `ENTER_FRAME` (`:53`, handler
    // at `:70-76`), gated on `levelDone`/`gamePaused` only — the countdown
    // holds `moveTank` (`PartGameArea.as:2808`), not the turret. The AS3 also
    // gets its *position* free, because there the turret is a child of the tank
    // (`Tank.as:63`); here it is a scene sibling, so it has to be placed, and
    // doing that inside the gated `drive` left it at the world origin for the
    // whole countdown while the body sat at the spawn point.
    if (!destroyed && shouldRun('tankDrive', levelDone)) {
      this.player.syncTurret(aim ?? undefined);
    }

    // **Ungated, as `PartInterface.update` has it.** `drawMinimap` sits at
    // `:1081` under `if(!gamePaused)` and nothing else — not the countdown, not
    // `levelDone`. A pause stops this scene updating, which is the same effect
    // the original's gate has.
    this.drawMinimap();
    // The pulse runs from the end of the countdown (`:721`), not from create.
    // 30 is the AS3's fixed rate, as every other frame conversion here does it.
    if (this.countdown.done) this.markerFrames += (delta / 1000) * 30;
    this.drawOffScreenMarkers();

    // No parallax. `createBackground` puts the ground tiles and every prop in
    // the same `bg` container (`:1145`, `:3551`), so they scroll as one and
    // nothing in the original moves at a different rate.
    //
    // This used to offset the tile position by `scrollX * 0.06` — an invented
    // depth cue. It made the ground pattern slide 6% against world space while
    // props stayed put, so props visibly drifted over the terrain. That was the
    // first bug in this port found by looking at it rather than by testing.
    this.ground.setTilePosition(this.groundOffset.x, this.groundOffset.y);

    // `:2832` — `spawnWarnings` and `handleWarnings` are inside the gate, and
    // `handleWarnings` is what calls `spawnEnemy` (`:2461`). So a resolved
    // level spawns nothing further; the warnings already on screen do not
    // resolve into enemies either.
    if (shouldRun('enemySpawning', levelDone)) this.updateWave(delta);

    // `:2839` — placed outside the level-done gate, as the AS3 has it.
    //
    // `handleParticles` sits after the explosion handlers and before
    // `handleMoney`, and outside `if(!levelDone)`, so in the original debris
    // keeps moving and fading while the results screen dims over it.
    //
    // **Observable as of T35.** `npm run look -- --particles` resolves a level
    // with debris in the air: the death blast's debris moves and expires while
    // every enemy sits at pixel-identical coordinates in the frames either
    // side. Before the `levelDone` gate landed this was unreachable, because
    // the scene was paused outright the moment a level resolved — see
    // `waves/levelDoneGate.ts` for the partition, and A0 in the audit.
    // `:2795-2803` — sits *before* the bullet handlers in the AS3's frame and
    // outside the level-done gate, so a hit taken on the last frame still
    // fades rather than freezing mid-tint.
    this.updateDamageTint(delta);
    this.updateTutorial(delta);
    this.updateIndicators();
    this.updateParticles(delta);
    // After the camera has settled for the frame, so the harness reads the
    // same mapping the player is looking at.
    this.publishArenaDebug();
    // Both fills move continuously while a cooldown drains, so this is a
    // per-frame publish rather than an on-change one.
    this.emitReloadBars();

    // `:2840` — outside the gate, next to the particles and for the same
    // reason. Collection is what the handover is waiting on.
    this.updateCoins(delta);

    // `:2833` — `handleEnemies` is inside the gate, and it is the largest
    // thing in there. Enemy movement, firing, contact damage, the status
    // timers and the heal auras all live inside it (`:4380` onward, with the
    // poison tick at `:6381`), so a resolved level freezes every enemy exactly
    // where it stood. That is what makes removing the pause safe: nothing is
    // left that can act on a tank the player no longer controls.
    if (shouldRun('enemies', levelDone)) {
      this.updateStatusEffects(delta);
      this.separationApplied = 0;
      this.forceBossPair();

    for (const enemy of [...this.enemies]) {
      // `:4519` — the Strength/Weakness cue's cooldown, counted at the top of
      // the enemy loop as the AS3 does, in its frames. See `impactCue.ts`.
      enemy.strongWeakTimer = Math.max(0, enemy.strongWeakTimer - (delta / 1000) * 30);

      // `:5174-5221` — this enemy's separation pairs, resolved **immediately
      // before it moves**. The AS3 nests the pair loop inside the same
      // per-enemy iteration, ahead of the decay at `:5365` and the integration
      // at `:5370`, and `Enemy.update` carries those two. Hoisting this into a
      // global pass over all enemies before any of them move would change the
      // result: the normal-vs-normal branch writes position immediately, so
      // later pairs in this frame are supposed to see the moved body.
      this.separateEnemy(enemy);

      // Velocity and radius are required by `AimTank`, not optional: Medium and
      // Hard lead the tank's motion, and a zero default would silently be the
      // Easy rule on every difficulty.
      enemy.update(
        {
          x: this.player.x,
          y: this.player.y,
          xVel: this.player.xVelPerFrame,
          yVel: this.player.yVelPerFrame,
          radius: this.player.radius,
        },
        delta,
      );

      // `:4948` TeleportOut and `:4975` TeleportIn — both gated on the enemy
      // being on screen (`checkWithinScreen(…, 100)` at `:4946`/`:4973`), the
      // same rule `EnemyShoot` uses below. A teleport the player cannot see is
      // silent.
      //
      // Read after `update` deliberately: the departure fires before the hop,
      // so `enemy.x/y` is still the old position, and the arrival fires after
      // `setPosition`, so it is the new one. Each is gated on the place the
      // AS3 gates it on.
      if (enemy.teleportedOut || enemy.teleportedIn) {
        const teleView = this.cameras.main.worldView;
        if (
          isAudibleAt(enemy.x, enemy.y, enemy.radius, {
            cameraX: teleView.x,
            cameraY: teleView.y,
            cameraWidth: teleView.width,
            cameraHeight: teleView.height,
          })
        ) {
          getSoundManager(this)?.queue(enemy.teleportedOut ? 'TeleportOut' : 'TeleportIn');
        }
      }

      // `DamageAddict` bleeds itself to death inside `update`. Routed through
      // the same `removeEnemy(enemy, true)` the status-effect tick uses, so the
      // death is indistinguishable downstream — kill count, money drop, wave
      // accounting and the level-complete check all key off that one call.
      if (enemy.health <= 0) this.removeEnemy(enemy, true);
    }
    this.trackTankReachedBottom();
    this.resolveDefenseBreaches();
    this.resolveHealAuras();

    this.updateEnemyFire(delta);
    }

    // Outside the gate, matching `:2836-2842` exactly: the explosion handlers,
    // the particle layer and the money. Death blasts are queued explosions, so
    // an enemy killed by a bullet still in flight after the level resolved
    // still detonates — `handleExplosionQueue` is outside too.
    this.flushDeathBlasts();
    // `:2824` — `handleFlag` is inside the countdown block too, so flags
    // cannot be captured before GO!. The tank cannot move to reach one anyway;
    // the gate is what makes that true rather than incidental.
    if (shouldRun('flag', levelDone) && shouldRunDuringCountdown('flag', countDownDone)) {
      this.updateFlag(delta);
    }
    this.updateOutcome(delta);
    this.emitWaveState();
    this.updateHud(delta);
  }

  /* ── setup ─────────────────────────────────────────────────────────────── */

  /**
   * Cosmetic zoom so a narrow room fills the window — prototype, see
   * `ROOM_FILL_PROTOTYPE_LEVELS`.
   *
   * Deliberately touches `camera.setZoom` and nothing else. The one place
   * gameplay reads the view (`cameraWidth`/`cameraHeight` fed to
   * `spawnPlacement`) takes `ViewportController`'s nominal viewport, which this
   * does not modify — so the off-camera spawn disqualifier still compares the
   * room against 640 and behaves identically zoomed or not.
   */
  private applyRoomFillZoom(): void {
    if (!roomFillEnabled(this.world, this.level)) return;
    const view = getViewportController(this)?.current;
    if (!view) return;
    this.cameras.main.setZoom(roomFillZoom(view, this.roomWidth));
  }

  private setupCamera(): void {
    const camera = this.cameras.main;
    this.applyCameraBounds();
    // lerp < 1 gives the soft trailing camera PartGameArea.as approximates
    // with its manual clamping, without the per-frame arithmetic.
    camera.startFollow(this.player, true, 0.12, 0.12);
    camera.setRoundPixels(false);
  }

  /**
   * Camera bounds, widened so a room smaller than the view stays centred.
   *
   * Phaser pins such a room flush against the viewport's left edge rather than
   * centring it, which reads as the map being cut off on the right — see
   * `centredCameraBounds`. Recomputed on resize because the view size is
   * window-dependent, so a bounds fixed at create time would be wrong the
   * moment the window changed.
   *
   * Physics bounds are untouched: this changes what is looked at, not where
   * anything may go.
   */
  private applyCameraBounds(): void {
    const camera = this.cameras.main;
    const bounds = centredCameraBounds(
      this.roomWidth,
      this.roomHeight,
      camera.width / camera.zoom,
      camera.height / camera.zoom,
    );
    camera.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);

    // Ground covers the whole padded rect, so the screen is full of world
    // rather than background colour. `groundOffset` keeps the texture phase
    // aligned to the room's origin, so the floor inside the arena is identical
    // to what it was before the padding existed.
    this.groundOffset = { x: bounds.x, y: bounds.y };
    this.ground.setPosition(bounds.x, bounds.y).setSize(bounds.width, bounds.height);

    this.drawMargin(bounds);
  }

  /** Redraws the margin treatment. Cheap, and only on resize or a style change. */
  private drawMargin(bounds: { x: number; y: number; width: number; height: number }): void {
    this.outOfBounds.clear();
    if (this.marginStyle === 'none') return;

    const rects = outOfBoundsRects(bounds, this.roomWidth, this.roomHeight);

    if (this.marginStyle === 'flat') {
      this.outOfBounds.fillStyle(0x000000, OUT_OF_BOUNDS_ALPHA);
      for (const r of rects) this.outOfBounds.fillRect(r.x, r.y, r.width, r.height);
      return;
    }

    for (const rect of rects) {
      for (const band of marginGradientBands(rect, OUT_OF_BOUNDS_BANDS, OUT_OF_BOUNDS_ALPHA)) {
        this.outOfBounds.fillStyle(0x000000, band.alpha);
        this.outOfBounds.fillRect(band.x, band.y, band.width, band.height);
      }
    }
  }

  private setupInput(): void {
    // `ScreenGame.as:352` reads the preference once, as the level is added.
    // Named `gameplayOptions`, and that is load-bearing rather than stylistic:
    // `optionConsumers.test.ts` proves every option has a reader by matching
    // two shapes, and `readGameplayOptions(...).key` is one of them while a
    // local called anything else is neither. Binding it under this name keeps
    // the guard working on a single read instead of reaching the save store
    // twice to satisfy a regex. A third shape would need adding there.
    const gameplayOptions = readGameplayOptions(getOptionsStore(this));
    this.crosshairEnabled = gameplayOptions.crosshair;
    this.fpsMeter = gameplayOptions.showFps ? createFpsMeter() : null;

    // Aiming reticle — the extracted CustomCursor bitmap (symbol 166), which is
    // the same art `Main.as:451` registers as the OS cursor `"MyCursor"`.
    this.crosshair = this.add
      .image(this.roomWidth / 2, this.roomHeight / 2, 'cursor')
      .setDisplaySize(28, 28)
      .setDepth(30)
      .setVisible(false);

    // Pointing at the arena takes the aim back from the on-screen stick.
    const pointAtArena = (): void => {
      this.touch.aim = null;
    };
    this.input.on('pointerdown', pointAtArena);
    this.input.on('pointermove', pointAtArena);

    // Null only if the game config turns the keyboard off. A phone has the
    // plugin and never sends it a key.
    const keyboard = this.input.keyboard;
    if (!keyboard) return;

    this.cursors = keyboard.createCursorKeys();
    this.wasd = keyboard.addKeys('W,A,S,D') as Record<
      'W' | 'A' | 'S' | 'D',
      Phaser.Input.Keyboard.Key
    >;

    // Stop arrow keys and space from scrolling the page underneath the canvas.
    keyboard.addCapture(['UP', 'DOWN', 'LEFT', 'RIGHT', 'SPACE', 'W', 'A', 'S', 'D', 'E', 'M']);

    // Space is the *secondary* trigger — `Main.space` in the AS3, against
    // `Main.mouse` for the primary. It stood in for the primary while there was
    // no secondary to bind it to; now that Mine exists it goes back to its real
    // job, and E takes over as the mouseless primary trigger.
    //
    // Read through `firePressed` and `secondaryPressed`; Space comes with the
    // cursor keys above.
    this.fireKey = keyboard.addKey('E');

    // Q toggles the two equipped slots, and refuses when the other is empty —
    // `ScreenGame.update`. Fill the second slot on the upgrades screen.
    keyboard.on('keydown-Q', () => this.cycleWeapon());

    if (import.meta.env.DEV) {
      // Cycles the margin treatment in place, so the three can be judged
      // against each other on one screen rather than by rebuilding between
      // them. DEV-AID: margin-style cycle (G).
      keyboard.on('keydown-G', () => {
        const next = (MARGIN_STYLES.indexOf(this.marginStyle) + 1) % MARGIN_STYLES.length;
        this.marginStyle = MARGIN_STYLES[next];
        this.applyCameraBounds();
        console.info(`[GameplayScene] margin style: ${this.marginStyle}`);
      });
    }

    if (import.meta.env.DEV) {
      // DEV-AID: kill the tank (K), so the defeat path is reachable at all.
      // Contact is the only ported damage source and it is capped by enemy
      // count — level 1-1 is 10 enemies at 5 damage against 100 HP, so losing
      // is arithmetically impossible until shooting enemies are ported.
      // Delete this with the rest of the dev aids.
      // DEV-AID: fund the shop (M). Replaces the old "own every primary" grant —
      // buying weapons is the real path now, and grants made the shop a no-op.
      keyboard.on('keydown-M', () => {
        this.currency += DEV_MONEY_GRANT;
        GameEvents.emit('currency:earned', {
          amount: DEV_MONEY_GRANT,
          total: this.currency,
        });
        console.info(`[GameplayScene] Dev: +${DEV_MONEY_GRANT} coins (banked on finish).`);
      });

      keyboard.on('keydown-K', () => {
        this.hp = 0;
        GameEvents.emit('player:damaged', {
          amount: 0,
          health: 0,
          maxHealth: TANK_MAX_HP,
        });
      });
    }
  }

  private setupHud(): void {
    // In-canvas text: it scrolls and scales with the world camera, so it stays
    // welded to the play area. Menu text lives in React instead.
    this.hudText = this.add
      .text(0, 0, '', {
        fontFamily: '"SWFMainFont", sans-serif',
        fontSize: '18px',
        color: '#fff4d6',
        stroke: '#2b1d05',
        strokeThickness: 4,
      })
      .setScrollFactor(0)
      .setDepth(100);

    /**
     * **Not `setScrollFactor(0)`, and that was T146's bug.** A scroll-factor-
     * zero object is placed in camera-pixel space with the zoom applied about
     * the camera centre, so a design-unit coordinate lands somewhere else
     * entirely — measured at zoom 2 as the middle of the play area, at double
     * size. This is positioned in world units against the live `worldView`
     * instead, every frame, in `drawMinimap`.
     */
    this.minimap = this.add.graphics().setDepth(100);

    /*
     * The panel's mask — `PartInterface` hangs one on the minimap at `:286`
     * (`minimap.mask = minimapMask`) and lets its shapes overhang underneath.
     *
     * This port needed none while every fill was a rectangle clipped
     * arithmetically by `clampToPanel`. T198 made the dots circles, and
     * clipping a circle's bounding box would slide its centre inward rather
     * than cutting it off — a dot at the room's edge would report the wrong
     * position. So the dots are drawn whole and cut here instead, which is
     * both the faithful arrangement and the correct one.
     *
     * Repositioned with the panel every frame in `drawMinimap`.
     */
    this.minimapMaskShape = this.make
      .graphics({ x: 0, y: 0 }, false)
      .fillStyle(0xffffff)
      .fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
    this.minimap.setMask(this.minimapMaskShape.createGeometryMask());

    /*
     * Screen space, T199 — this is the jitter fix.
     *
     * The panel was a world object glued to `camera.worldView`, and it
     * twitched: `drawMinimap` runs in `update`, while `Camera.preRender` — the
     * follow lerp, the `roundPixels` floor at `Camera.js:558`, and the
     * `worldView` recompute — runs from `CameraManager.render`, *after* it. So
     * the panel was placed from the previous frame's camera and its on-screen
     * offset each frame was `(scroll[n-1] - scroll[n]) * zoom`: whole-pixel
     * jumps that changed with the tank's speed.
     *
     * At `setScrollFactor(0)` the panel never reads the scroll, so the frame
     * ordering stops mattering. The mask has to match or it would clip a
     * rectangle of the world instead of the panel.
     */
    this.minimap.setScrollFactor(0);
    this.minimapMaskShape.setScrollFactor(0);

    // Same layer as the minimap: screen furniture over the world. Positioned
    // in world units against the live `worldView`, for the reason `A17` gives.
    this.flagMarkerSprite = this.add
      .image(0, 0, `unit-${MARKER_CLIPS.MarkerFlag.shapes[0]}`)
      .setDepth(100)
      .setVisible(false);

    /**
     * **The enemy marker pool is emptied here, and here is the point.**
     *
     * `this.scene.restart` (`:1175` retry, `:1205` next level) runs the scene's
     * `SHUTDOWN`, and Phaser's `DisplayList.shutdown` calls `destroy(true)` on
     * every object it holds — the pool's images included. The array survives,
     * because it is a field on a scene instance Phaser reuses across runs. So
     * on the second run `drawOffScreenMarkers` found a pool already long enough
     * (it only grows `while (length < wanted.length)`), created nothing, and
     * called `setTexture` on a destroyed image — `this.scene` is `undefined`
     * there, so every frame with an off-screen enemy threw.
     *
     * It belongs in `create` next to `flagMarkerSprite` rather than in the
     * `init` reset block, because *this* is the position that makes it safe:
     * the two fields beside it are rebuilt per run by construction, and a third
     * marker added here inherits that instead of depending on someone
     * remembering a line in a reset block 700 lines up. The minimap never had
     * this bug for exactly that reason.
     *
     * No `destroy()` loop: the shutdown already ran, and destroying a destroyed
     * object is a no-op early return anyway.
     */
    this.enemyMarkers = [];

    this.layout();
  }

  /**
   * Prepares the wave for this level. Enemies now arrive progressively rather
   * than all at once: the pool is drawn without replacement, paced by the
   * level's own spawn interval, each announced by a warning marker.
   */
  /**
   * Resolves the level and adopts its room size.
   *
   * Must run before anything that sizes the world — physics bounds, the ground
   * tile, the tank's clamp and the camera all take the room's extent, and they
   * are built at the top of `create()`. This used to sit inside `startWave()`,
   * which runs after all of them, so the room size could not come from the spec
   * and was hardcoded to 640x960 instead.
   */
  private resolveLevelSpec(): void {
    // Dev levels are synthetic specs, not table rows. Guarded so they cannot
    // be reached in a production build even if something asks for one.
    const spec =
      (import.meta.env.DEV ? devLevelSpec(this.world, this.level) : null) ??
      getLevel(this.world, this.level);

    this.levelSpec = spec ?? null;
    this.roomWidth = spec?.roomWidth ?? FALLBACK_ROOM.width;
    this.roomHeight = spec?.roomHeight ?? FALLBACK_ROOM.height;
  }

  private startWave(): void {
    const world = this.world;
    const level = this.level;
    const spec = this.levelSpec;
    if (!spec) return;

    this.wave = createWaveState(specForDifficulty(spec, this.difficulty));

    // `PartInterface.as:288` — 1-1 with a fresh, incomplete tutorial skips the
    // countdown outright, so a brand-new player never sees one. Every other
    // level starts it at 60 AS3 frames.
    //
    // The tutorial's own state decides this, which is why it is read here
    // rather than passed in: `startWave` is the only place that knows both the
    // level and the profile. `this.profile.tutorial` is the *resolved* state —
    // the stored preference and the `?tutorial=1` override have both already
    // been applied to it in `create` (`:745-756`).
    const tutorial = this.profile.tutorial;
    this.countdown = createCountdown(
      countdownSkipped({
        world,
        level,
        tutorialOn: tutorial.on,
        tutorialCompleted: tutorial.completed,
        tutorialStepsDone: tutorial.done.length,
      }),
    );
    this.wave.countDownDone = this.countdown.done;
    // Stamped on the first update, not here — see the field.
    this.levelStartedAtMs = 0;
    // A skipped countdown (`:288`) publishes nothing, so the panel never
    // appears for the one level the AS3 hides it on.
    if (this.countdown.done) GameEvents.emit('countdown:changed', null);
    else this.publishCountdown();

    // Captured once, so `flagsTaken` is a difference rather than a count the
    // tutorial would have to be told separately.
    this.flagsAtStart = this.wave.flagsLeft;
    // `:305-308` — set at level start from the level's own boss count, not by
    // watching three bosses be alive together. It is a property of the level,
    // so a Boss level with two bosses can never earn BossOnlySpecial however it
    // is played.
    this.levelFlags.threeBosses = this.wave.bossAmount >= 3;
    this.spawnRng = new Phaser.Math.RandomDataGenerator([`spawn-${world}-${level}`]);

    console.info(
      `[GameplayScene] Wave ${world}-${level} (${spec.mode}): ` +
        `${spec.totalEnemies} enemies, interval ${this.wave.reloadTimeEnemyMax} frames, ` +
        `${spec.enemies.map((e) => `${e.count}x${e.type}${e.level}`).join(', ')}`,
    );
  }

  /** Draws, places and announces one enemy when the wave allows it. */
  private updateWave(deltaMs: number): void {
    const wave = this.wave;
    const spec = this.levelSpec;
    if (!wave || !spec) return;

    const random = (): number => this.spawnRng.frac();

    // `:7153` — the tutorial holds spawning until the player has fired. Passed
    // into `tickWave` rather than wrapped around it, so the rule lives with the
    // timer it modifies. Inert whenever the tutorial is off or past AimShoot.
    tickWave(wave, deltaMs, tutorialHoldsPlay(this.profile.tutorial));

    if (canSpawn(wave)) {
      const drawn = drawEnemy(wave, { countsByType: this.livePopulation() }, random);
      if (drawn) {
        // The *live* viewport, not the AS3's 640x400 stage. This port's camera
        // height is `renderHeight / zoom` and varies with the window, so a
        // constant here protects the wrong rectangle and spawns land on screen.
        const view = getViewportController(this)?.current;
        const placement = placeWarning({
          mode: spec.mode,
          roomWidth: this.roomWidth,
          roomHeight: this.roomHeight,
          cameraWidth: view?.logicalWidth ?? this.cameras.main.width / this.cameras.main.zoom,
          cameraHeight: view?.logicalHeight ?? this.cameras.main.height / this.cameras.main.zoom,
          isBoss: drawn.level === 'B',
          countDownDone: wave.countDownDone,
          random,
        });

        const warning = createWarning({ ...drawn, ...placement });
        this.warnings.push(warning);
        this.addWarningMarker(warning);
        registerSpawn(wave);
        this.recordSpawnDebug(placement, wave.countDownDone);
      }
    }

    this.advanceWarnings(deltaMs);
  }

  /** Counts down the markers and spawns whatever has matured. */
  private advanceWarnings(deltaMs: number): void {
    if (this.warnings.length === 0) return;

    const { pending, matured } = tickWarnings(this.warnings, deltaMs);

    // tickWarnings returns fresh objects, so remap the markers by index.
    const markers = this.warnings.map((w) => this.warningMarkers.get(w));
    this.warningMarkers.clear();
    for (const [index, warning] of this.warnings.entries()) {
      const marker = markers[index];
      const stillPending = pending.find(
        (p) => p.x === warning.x && p.y === warning.y && p.type === warning.type,
      );
      if (stillPending && marker) {
        this.warningMarkers.set(stillPending, marker);
        // **`setDisplaySize`, not `setScale`.** `warningScale` is a 1.0 -> 0.3
        // factor on the clip's natural size, and `unit-375` is rasterised at
        // `UNIT_RASTER_SCALE`, so a texture-relative `setScale` drew it at
        // ~150 units instead of 75 the moment the placeholder dot was replaced.
        // That is the oversampled-raster trap `manifest.ts` documents.
        //
        // The old `* 0.5` went with it: it was damping the dot's base size and
        // has no AS3 basis.
        const size = WARNING_ART_SIZE * warningScale(stillPending);
        marker.setDisplaySize(size, size);
      } else if (marker) {
        marker.destroy();
      }
    }

    this.warnings = pending;
    for (const warning of matured) this.spawnFromWarning(warning);
  }

  private addWarningMarker(warning: Warning): void {
    // `WarningEnemy` — sprite 376 places shape 375, `frameCount: 1`. Drawn at
    // its authored 75x75; it replaced a red-tinted `particle-dot` at 34x34, so
    // the marker is both real art and its true size now. No tint and no alpha
    // knock-down — the art carries its own colour, and the 0.75 was damping a
    // solid disc.
    const marker = this.add
      .image(warning.x, warning.y, `unit-${WARNING_SHAPE}`)
      .setDisplaySize(WARNING_ART_SIZE, WARNING_ART_SIZE)
      .setDepth(6);
    this.warningMarkers.set(warning, marker);
  }

  private spawnFromWarning(warning: Warning): void {
    const wave = this.wave;
    const spec = this.levelSpec;
    if (!wave || !spec) return;

    const enemy = Enemy.spawn(this, {
      type: warning.type,
      level: warning.level,
      difficulty: this.difficulty,
      mode: spec.mode,
      roomWidth: this.roomWidth,
      roomHeight: this.roomHeight,
      x: warning.x,
      y: warning.y,
      wall: warning.wall,
    });

    if (enemy) {
      this.enemies.push(enemy);
      registerEnemySpawned(wave);
    }
  }

  /**
   * Where the player is aiming: the on-screen stick, or the pointer's current
   * world position, recomputed every frame.
   *
   * Deliberately not `pointer.worldX/worldY`: Phaser writes those in exactly
   * one place — `InputManager.hitTest`, reached only from
   * `InputPlugin.hitTestPointer` during pointer *event* processing. Nothing
   * refreshes them when the camera scrolls, so with the mouse held still while
   * the tank drives, the aim point stays pinned to the world position the
   * cursor was last over instead of tracking the cursor on screen.
   *
   * `camera.getWorldPoint` applies the current camera transform to the
   * pointer's screen coordinates, which is correct on every frame.
   */
  private pointerWorldPoint(): Phaser.Math.Vector2 | null {
    if (this.touch.aim) {
      const { x, y } = stickAimPoint(this.touch.aim, this.player, this.cameras.main.worldView);
      return this.aimScratch.set(x, y);
    }
    const pointer = this.input.activePointer;
    if (!pointer.active) return null;
    // Reuses a scratch vector; getWorldPoint writes into the output argument.
    return this.cameras.main.getWorldPoint(pointer.x, pointer.y, this.aimScratch);
  }

  /**
   * Fires while held, advances bullets, and resolves hits.
   *
   * The AS3 fires on `Main.mouse`; here either the pointer or Space works so
   * the scene is usable without a mouse.
   */
  private updateFiring(deltaMs: number): void {
    tickFiring(this.firing, deltaMs);

    const held = this.input.activePointer.isDown || this.firePressed;
    const before = this.firing.reloadTime;
    if (held && this.weapon && this.weaponStats) {
      const shots = fire(this.firing, this.weapon, this.weaponStats, {
        x: this.player.x,
        y: this.player.y,
        towerRotation: this.player.towerRotationDegrees,
        // Only the Flamethrower consumes these; every other spec ignores them.
        tankXVel: this.player.xVelPerFrame,
        tankYVel: this.player.yVelPerFrame,
      });

      // A beam has nothing in flight: it resolves entirely on the frame it
      // fires, so it never becomes a Bullet.
      if (shots.length > 0 && this.weapon.isBeam) {
        this.fireBeam();
        this.advanceBullets(deltaMs);
        return;
      }

      if (shots.length > 0) {
        // An empty key means the weapon has no one-shot report. The
        // Flamethrower is the one such weapon: `:3786-3788` sets
        // `flameThrowerPlay = true` in the same branch that spawns the
        // `BulletFire`, so its report is the sustained loop below rather than
        // a `queue()`.
        if (this.weapon.sound) getSoundManager(this)?.queue(this.weapon.sound);
        // `:3788`. A **keep-alive, not a start** — `handleLoops` clears
        // `requested` every frame (`SoundManager.as:1040-1041`), so this has to
        // re-fire on each firing frame or the loop fades out. Which is why it
        // sits on the spawn path, exactly where the AS3 puts it: a frame that
        // produces no round is a frame the original does not re-assert either.
        if (this.weapon.isFlame) getSoundManager(this)?.keepLoopAlive('FlameThrower');
        const bulletClass = this.weapon.bulletClass ?? 'Bullet';
        // Range is a distance in the table; a flame's life is that distance
        // divided by its speed. See weapons/flames.ts.
        // The multiplier has to reach the flame itself, not just the range it
        // was derived from — the density rule overwrites lifetime two frames
        // in, and would otherwise discard it. See FLAME_RANGE_MULTIPLIER.
        const flame = this.weapon.isFlame
          ? {
              lifetimeMax: flameLifetimeMax(
                this.weaponStats.flameRange ?? 0,
                this.weapon.bulletSpeed,
              ),
              rangeMultiplier: FLAME_RANGE_MULTIPLIER,
            }
          : null;
        for (const spec of shots) {
          const round = new Bullet(this, spec, this.roomWidth, this.roomHeight, bulletClass, flame);
          // `:3761` — the weapon's own column, carried onto each round it
          // fires, exactly as the AS3 assigns it at the spawn site.
          round.borderSound = this.weapon?.borderSound ?? null;
          this.bullets.push(round);

          // `:3960-3972` — the barrel flash, sized by the primary weapon's
          // name. Per round rather than per volley, because that is where the
          // AS3 puts it; the Shotgun's "only the round down the barrel" rule
          // lives inside `muzzleFlareFor` and depends on seeing each round.
          const flare = muzzleFlareFor({
            weaponName: this.weapon?.name ?? '',
            tankX: this.player.x,
            tankY: this.player.y,
            rotation: spec.rotation,
            towerRotation: this.player.towerRotationDegrees,
          });
          if (flare) this.burst(flare, devFlareHold());
        }
      }
    }

    // `:3732-3739` — recorded on a shot actually leaving the barrel, which is
    // what the reload clock moving tells us. Holding fire through a reload sets
    // nothing, so a level spent with the button down but never able to fire
    // still counts as no weapons used.
    if (this.firing.reloadTime > before) {
      if (this.weapon?.name === 'Timed Bomb Cannon') {
        this.levelFlags.timedBombsFired = true;
      } else {
        this.levelFlags.otherThanTimedBombsFired = true;
      }
      // A *primary* ends "specials only"; a secondary above does not.
      this.levelFlags.onlySpecialWeapons = false;
      this.levelFlags.noWeaponsUsed = false;
    }

    // `:1762` runs inside the bullet loop, ahead of the move — the rocket turns
    // and then travels along the new heading in the same frame.
    this.steerRockets();
    this.advanceBullets(deltaMs);
  }

  /**
   * Lays down the laser segment and damages everything on it, once.
   *
   * The AS3 restricts hits to enemies inside the camera view (`:5565`), which
   * matters because the beam is 1000 units long and outruns the screen.
   */
  private fireBeam(): void {
    if (!this.weaponStats) return;

    const beam = createBeam(
      this.player.x,
      this.player.y,
      this.player.towerRotationDegrees,
    );

    getSoundManager(this)?.queue('WeaponLaser');
    this.drawBeam(beam);

    // Held for this frame's hazard sweep — the `collidingWithLaser` flag at
    // `:5574`, cleared again next frame.
    //
    // There is no companion beam field: `:7083`'s patch sweep is not fed (B1),
    // so the shot has only one read now rather than two. Re-wiring it means
    // restoring a `activeBeam` field here and at both clear sites.
    this.laserTouched = new Set();

    const targets = this.enemies.map((enemy) => ({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
    }));

    const view = this.cameras.main.worldView;
    const onScreen = (_t: { x: number; y: number }, i: number): boolean => {
      const enemy = this.enemies[i];
      // `:6195` — ground hazards and the beam skip untargetable enemies too.
      return enemy.targetable && view.contains(enemy.x, enemy.y);
    };

    // Snapshot first: removing an enemy mid-loop would shift the indices.
    const caught = findBeamHits(beam, targets, onScreen).map((i) => this.enemies[i]);

    for (const enemy of caught) {
      // Immune enemies take nothing at all — the AS3 gates the whole block on
      // `laserDamageMultiplier > 0`, and `collidingWithLaser` is set *inside*
      // that gate (`:5572`), so an immune enemy standing in ice still freezes.
      if (enemy.damageMultipliers.Laser <= 0) continue;

      this.laserTouched.add(enemy);

      // Unlike fire, the laser thaws *and* damages.
      if (enemy.status.frozen) {
        enemy.status.frozen = false;
        enemy.status.frozenTimer = 0;
      }

      getSoundManager(this)?.queue('ImpactLaser');
      const result = applyBulletDamage(
        enemy.health,
        this.weaponStats.damage,
        enemy.damageMultipliers,
        'Laser',
      );
      this.damageEnemy(enemy, result.damageDealt);

      // Read back from the enemy, as in `hitEnemy`: the hit may have healed it.
      if (enemy.health <= 0) {
        this.removeEnemy(enemy, true);
      } else {
        enemy.flashDamage(impactFeedback(enemy.damageMultipliers, 'Laser'));
      }
    }
  }

  /** Stand-in visual: the extracted BulletLaser art is not among the assets. */
  private drawBeam(beam: ReturnType<typeof createBeam>): void {
    const line = this.add
      .line(0, 0, beam.start.x, beam.start.y, beam.end.x, beam.end.y, 0xff3b6b)
      .setOrigin(0, 0)
      .setLineWidth(beam.radius / 2)
      .setDepth(13)
      .setAlpha(0.9);

    this.tweens.add({
      targets: line,
      alpha: 0,
      duration: 140,
      onComplete: () => line.destroy(),
    });
  }

  /**
   * Re-acquires and steers a homing round.
   *
   * `:1716` only rescans when the current target is gone — null, destroyed,
   * invisible, teleporting or off-screen — so a round keeps its target while
   * it remains valid rather than re-picking the nearest every frame.
   */
  private steerMagic(bullet: Bullet): void {
    const view = this.cameras.main.worldView;
    // `:4115` and `:1720` both filter candidates on screen presence *and*
    // targetability. The second half used to be missing here, with a comment
    // saying `invisible` and `teleporting` came from the unported loop and no
    // enemy set them. Ghost and ScaredGhost set them now.
    const valid = (enemy: Enemy): boolean =>
      enemy.active &&
      this.enemies.includes(enemy) &&
      enemy.targetable &&
      view.contains(enemy.x, enemy.y);

    let target = bullet.magicTarget as Enemy | null;
    // ── Deliberate divergence from the AS3 ────────────────────────────────
    // `:1716` drops the current target when it is null, gone, invisible, or
    // **not teleporting** — that last clause is missing its negation. Every
    // other site writes `!(x.teleporting == null || !x.teleporting)` for "is
    // teleporting"; there it is un-negated, so the clause is true for almost
    // every enemy and the round re-picks a target every single frame.
    //
    // `:1743` and `:1766` get it right, so the original disagrees with itself.
    // Fixed rather than reproduced: unlike Group A's stat quirks this changes
    // how a shipped weapon behaves, and holding a target is plainly the intent
    // of a homing round. `enemyVisibility.test.ts` asserts the target persists.
    if (!target || !valid(target)) {
      const targets = this.enemies.map((enemy) => ({
        x: enemy.x,
        y: enemy.y,
        radius: enemy.radius,
      }));
      const index = findMagicTarget(
        { x: bullet.x, y: bullet.y },
        targets,
        // On screen and not already chained through. `invisible` and
        // `teleporting` come from the unported loop and no enemy sets them.
        (_t, i) => valid(this.enemies[i]) && !bullet.hasHit(this.enemies[i]),
      );
      target = index === -1 ? null : this.enemies[index];
      bullet.magicTarget = target;
    }

    if (!target) return;

    // Instant turn at full speed — the AS3 overwrites velocity outright.
    const { xVel, yVel } = magicVelocity(
      { x: bullet.x, y: bullet.y },
      { x: target.x, y: target.y },
      bullet.speedPerFrame,
    );
    bullet.steer(xVel, yVel);
  }

  private advanceBullets(deltaMs: number): void {
    if (this.bullets.length === 0) return;

    const surviving: Bullet[] = [];

    // `enemy.onFire` — reset before the bullet loop at `PartGameArea.as:5554`,
    // so it is a same-frame dedup flag rather than a status effect. It stops
    // several overlapping flames all burning one enemy in a single frame.
    const burnedThisFrame = new Set<Enemy>();

    const spawnedPieces: Bullet[] = [];

    // Flame positions for the density rule; every bullet counts, as in the AS3.
    const flamePoints = this.bullets.map((b) => ({ x: b.x, y: b.y }));

    // `:1906` — the two food rounds bounce off the camera's edges, not the
    // room's walls, so this must be the *live* rect and is read every frame.
    // `worldView` is Phaser's equivalent of `-cameraPosX`/`cameraWidth`.
    const view = this.cameras.main.worldView;
    const camera = { left: view.x, top: view.y, width: view.width, height: view.height };

    for (const bullet of this.bullets) {
      if (!bullet.advance(deltaMs, camera)) {
        // `:1844` — a round leaving the room hits the border, and its weapon's
        // `borderSound` column picks one of three. Ungated by the on-screen
        // rule: the AS3 pushes this straight, unlike the six sites in
        // `audio/onScreenGate.ts`. Kept ungated deliberately, and pinned as a
        // pair with a gated sound so the two cannot be normalised into one.
        if (bullet.borderSound) {
          getSoundManager(this)?.queue(`Border${bullet.borderSound}`);
        }

        /*
         * `:1815-1837` — debris off the wall it struck, beside the sound the
         * same block plays. Three pieces in a 90-degree fan pointing back into
         * the room, and six at a corner: see `effects/wallImpact.ts`.
         *
         * The position has to be the one **after** the step, which is what
         * crossed the border — `advance` discards it when it culls, so it is
         * recomputed through `steppedPosition` rather than being derived here
         * a second time. `bullet.x` is still inside the room and would put the
         * burst a frame short of the wall.
         */
        const exit = steppedPosition(
          { x: bullet.x, y: bullet.y, ...bullet.velocity },
          deltaMs,
        );
        const bursts = wallImpactBursts({
          x: exit.x,
          y: exit.y,
          // The same margin the cull used, or the burst cannot tell which
          // wall was struck — see `WallImpactInput.contactInset`.
          contactInset: bullet.wallContactInset,
          roomWidth: this.roomWidth,
          roomHeight: this.roomHeight,
        });

        /*
         * ── The round goes first, then the debris from where it stopped ────
         *
         * Ordering inside one frame does not change what a renderer draws —
         * both happen before the frame is painted — so this is not a fix for a
         * frame of lag. It is written this way because it is the sequence the
         * report described ("the projectile should disappear when it hits the
         * wall, and only then the particles from that place"), and code that
         * reads in the order of the thing it models is the version that
         * survives someone else editing it.
         *
         * `destroy()` before the burst is also what makes the round's own
         * sprite unable to overlap its debris under any future change to when
         * particles are drawn.
         */
        bullet.destroy();
        for (const spawn of bursts) this.burst(spawn);
        continue;
      }

      // Homing runs before flight, so a newly acquired target is steered to on
      // the same frame the old one died.
      if (bullet.isSeeking) this.steerMagic(bullet);

      // A flame dies on its own timer, not at the border. Counting its
      // neighbours here is what implements the density rule — a lone flame is
      // cut short two frames after it leaves the muzzle.
      if (bullet.isFlame) {
        let crowd = 0;
        for (const point of flamePoints) {
          if (Math.hypot(point.x - bullet.x, point.y - bullet.y) < FLAME_CROWD_RADIUS) {
            crowd += 1;
          }
        }
        if (!bullet.advanceFlameLife(deltaMs, crowd)) {
          bullet.destroy();
          continue;
        }
      }

      const targets = this.enemies.map((enemy) => ({
        x: enemy.x,
        y: enemy.y,
        radius: enemy.radius,
      }));
      // Two reasons to skip an otherwise valid target:
      //   - a penetrating round would re-trigger every frame it spent inside
      //     an enemy it has already damaged
      //   - a bomb round passes straight over anything already carrying one,
      //     because `:5826` guards the whole attach block on `!gotBomb`
      let canHit: ((target: HitTarget, i: number) => boolean) | undefined;
      // `:5552` gates the whole bullet loop on targetability, so this applies
      // to every bullet kind before any per-weapon rule below.
      const reachable = (i: number): boolean => this.enemies[i].targetable;

      if (bullet.isFlame) canHit = (_t, i) => reachable(i) && !burnedThisFrame.has(this.enemies[i]);
      // `:5917` for magic, `:5647` for a rocket — the same sentence in both:
      // damages anything while it has no target, and only its target once it
      // does. Never the same enemy twice.
      //
      // A rocket has no chain state, so `isMagic` alone would exclude it and it
      // would detonate on the first enemy it met rather than flying through to
      // the one it was launched at.
      else if (bullet.isMagic || bullet.isLocked) {
        canHit = (_t, i) => {
          const enemy = this.enemies[i];
          if (!enemy.targetable || bullet.hasHit(enemy)) return false;
          return bullet.magicTarget === null || bullet.magicTarget === enemy;
        };
      }
      else if (bullet.penetrates) canHit = (_t, i) => reachable(i) && !bullet.hasHit(this.enemies[i]);
      else if (bullet.attachesBomb)
        canHit = (_t, i) => reachable(i) && !this.enemies[i].status.gotBomb;
      else canHit = (_t, i) => reachable(i);

      // A flame keeps burning for its whole life and hits everything it
      // overlaps, so it resolves against every target rather than the first.
      // It never records hits — there is no already-hit list for fire, only
      // the per-frame flag, so one flame burns the same enemy every frame.
      if (bullet.isFlame) {
        // Resolve indices to enemies *before* burning any of them: burnEnemy
        // can kill, which splices the live array and leaves every later index
        // pointing at the wrong enemy — or past the end. Same snapshot rule
        // queueExplosion already follows.
        const caught = findAllHits(bullet.hitState, targets, canHit).map(
          (i) => this.enemies[i],
        );
        for (const enemy of caught) {
          burnedThisFrame.add(enemy);
          this.burnEnemy(enemy, bullet);
        }
        surviving.push(bullet);
        continue;
      }

      const index = findHit(bullet.hitState, targets, canHit);

      if (index === -1) {
        surviving.push(bullet);
        continue;
      }

      const struck = this.enemies[index];
      let killed = false;

      // A bomb round does nothing on contact: direct damage is closed by
      // `explosion == true` and the impact blast excludes BulletBomb, so the
      // attachment is its entire effect. The blast comes later, from the
      // status tick, wherever the host has walked to by then.
      if (bullet.attachesBomb) {
        applyBomb(struck.status, {
          bombTimer: bullet.bombTimer,
          explosionRadius: bullet.explosionRadius,
          damage: bullet.damage,
        });
        // `:5828` — the sound *and* three pieces of the enemy, thrown as the
        // round sticks. Both come out of `impactBurst`, whose `Bomb` shape is
        // the one that survives an immune enemy: the bomb attaches to anything
        // it can reach, so the AS3 guards this on `!gotBomb` alone.
        this.spawnImpactBurst(struck, bullet);
      }
      // An exploding round deals no direct damage — the AS3 branches on
      // `theBullet.explosion == false` for the direct path and only queues a
      // blast otherwise. See weapons/explosions.ts.
      else if (bullet.explodes) this.queueExplosion(bullet);
      // **The one direct hit, for every kind of round.** The AS3's branches at
      // `:5990-6126` are an else-if chain with a single subtraction each, so
      // nothing below may damage `struck` again. The magic and cake branches
      // both used to, and those weapons dealt double.
      else killed = this.hitEnemy(struck, bullet);

      // A magic round chains: it spends one of its targets and carries on
      // unless that was the last. `:5822` evaluates the budget *before* the
      // decrement, so `targetsLeft == 1` means this hit is final.
      if (bullet.isMagic) {
        getSoundManager(this)?.queue('ImpactMagic');

        const wasFinal = bullet.onFinalTarget;
        bullet.recordHit(struck);
        bullet.registerMagicHit();

        // `:5949` nudges the round forward a frame so it clears the enemy it
        // just hit rather than sitting inside it.
        bullet.advance((1000 / 30) * 1);

        if (wasFinal) bullet.destroy();
        else surviving.push(bullet);
        continue;
      }

      // `:5678` — the parent cake round striking a DamageAddict, before the
      // burst. DamageAddict is immune to damage, so this is the only trace the
      // hit leaves.
      if (struck.enemyType === 'DamageAddict') {
        this.levelFlags.damageAddictEnemyCake = true;
      }

      // A cake round or slice is spent on whatever it touches, and bursts only
      // if that killed it. `:5822`'s `hitByCake` clause, which lets a slice
      // pass through an enemy that already burst this frame, needs no
      // counterpart: `:6160` sets the flag on a kill alone, and a killed enemy
      // is already out of `this.enemies` here, so no later slice can reach it.
      if (bullet.burstsIntoCake) {
        this.cakeImpacts += 1;
        if (killed) this.burstCake(bullet, struck, spawnedPieces);
        bullet.destroy();
        continue;
      }

      // `dead = true` at PartGameArea.as:5822 is guarded by an exclusion list
      // that BulletPenetrate is on, so it carries on instead of being removed.
      if (bullet.penetrates) {
        bullet.recordHit(struck);
        surviving.push(bullet);
      } else {
        bullet.destroy();
      }
    }

    // Fragments join at the end, so they cannot burst again in the frame that
    // created them.
    this.bullets = [...surviving, ...spawnedPieces];

    /*
     * Last, because `Bullet.advance` sets the angle from `motion.rotation` on
     * every frame it runs — a write before the flight would be overwritten by
     * it. Display only; see `Bullet.faceHeading`.
     */
    for (const bullet of this.bullets) bullet.faceHeading();
  }

  /**
   * Shatters a cake round into its ring of fragments around the enemy it killed.
   *
   * The caller has already dealt the hit and knows it was lethal; this deals no
   * damage of its own. Fragments carry the parent's piece count, so any of
   * them can burst again on another enemy; see weapons/cake.ts.
   *
   * ── The burst is a death effect, not an impact effect ───────────
   * This used to spawn the ring on **every** hit, with a comment claiming that
   * was the AS3's behaviour. It is the opposite. `:6132`'s spawn block sits in
   * the `else` of `:5981`, whose condition is
   * `theEnemy.hp - theBullet.damage > 0 || enemyType == "DamageAddict"` — the
   * enemy *surviving*. So the original bursts only on a lethal hit, and the
   * upgrade's own description says so: "**If an enemy is killed** by a cake or
   * a cake slice, the enemy will shoot cake slices."
   *
   * A DamageAddict is named in that condition and so counts as surviving
   * however much damage it takes; it never bursts. Keying off the kill rather
   * than the hp arithmetic reproduces that for free — it does not die, so it
   * does not burst.
   */
  private burstCake(bullet: Bullet, struck: Enemy, out: Bullet[]): void {
    this.cakeBursts += 1;

    const pieces = spawnCakePieces(
      {
        pieces: bullet.cakePieces,
        damage: bullet.damage,
        // Only the parent round halves; a fragment passes its damage on.
        isParent: bullet.isCakeParent,
      },
      { x: struck.x, y: struck.y, radius: struck.radius },
    );

    getSoundManager(this)?.queue('ImpactCake');
    for (const piece of pieces) {
      out.push(new Bullet(this, piece, this.roomWidth, this.roomHeight, 'BulletCakePiece'));
    }
  }

  /**
   * Ticks every enemy's poison/bomb/freeze timers and acts on the result.
   *
   * Poison damage is applied here rather than in `Enemy` so that a kill goes
   * through the same `removeEnemy` path as any other, and a bomb blast reaches
   * `spawnExplosion` — which is what lets it damage neighbours, not just its
   * host.
   */
  private updateStatusEffects(deltaMs: number): void {
    if (this.enemies.length === 0) return;

    const blasts: ExplosionSpec[] = [];

    for (const enemy of [...this.enemies]) {
      const result = enemy.tickStatus(deltaMs);

      // `:6375-6388` — a poisoned enemy puffs on its own clock, which
      // is deliberately not the damage clock: the AS3 keeps `poisonParticleTimer`
      // separate from the poison tick so the two rates are independent. Size
      // and speed both scale off the enemy's radius, and a boss gets its own
      // type at half the outward speed (`:6385`).
      if (enemy.status.poisonTimer > 0) {
        enemy.poisonParticleTimer -= (deltaMs / 1000) * 30;
        if (enemy.poisonParticleTimer <= 0) {
          const boss = enemy.enemyLevel === 'B';
          this.burst({
            type: boss ? 'PoisonBoss' : 'Poison',
            count: 1,
            x: enemy.x,
            y: enemy.y,
            distance: 0,
            startAngle: 0,
            randAngle: 360,
            addVel: 1 + enemy.radius / (boss ? 30 : 15),
            addMaxScale: 0.1 + enemy.radius / 15,
            addMinScale: enemy.radius / 40,
          });
          enemy.poisonParticleTimer = Math.max(
            0,
            enemy.poisonParticleTimer + POISON_PUFF_PERIOD,
          );
        }
      }

      if (result.damage > 0) {
        this.damageEnemy(enemy, result.damage, true);
        if (enemy.health <= 0) this.removeEnemy(enemy, true);
      }

      blasts.push(...result.explosions);
    }

    // Deferred: a bomb can kill its own host, and spawning the blast inside the
    // loop above would mutate `this.enemies` while it is being walked.
    for (const blast of blasts) this.spawnExplosion(blast);
  }

  /**
   * The secondary weapon: places mines on Space, then detonates any an enemy
   * has walked into.
   *
   * Mines are checked *after* placement in the same frame, matching the AS3's
   * ordering — `tankAttack` runs before `handleMines`. In practice a mine
   * dropped under the tank cannot detonate on the placing frame anyway, since
   * an enemy that close would already have hit the tank.
   */
  /**
   * Raises the shield — `:4102-4107`.
   *
   * Consumes the cooldown the same way `placeMine` does, so the two secondaries
   * share one clock rather than each inventing a gate. Returns whether it fired,
   * which is what the achievement flags key off.
   */
  private raiseShield(): boolean {
    if (!this.secondaryStats) return false;

    this.shield = raiseShield(this.secondaryStats.duration);
    return this.shield.on;
  }

  /**
   * Throws a grenade at the cursor — `:4001-4056`.
   *
   * Consumes the shared secondary cooldown the same way the other two do. The
   * aim point is the live pointer in world units; see `throwGrenade` for why the
   * AS3's camera correction has no counterpart here.
   */
  private throwGrenade(): boolean {
    if (!this.secondaryStats) return false;

    const aim = this.pointerWorldPoint();
    if (!aim) return false;

    const state = throwGrenade({
      tankX: this.player.x,
      tankY: this.player.y,
      towerRotation: this.player.towerRotationDegrees,
      targetX: aim.x,
      targetY: aim.y,
      radius: GRENADE_RADIUS,
    });

    // `ObjectGrenade` / `ObjectIceGrenade` / `ObjectPoisonGrenade` — three
    // **distinct** shapes in the SWF (1180 / 1178 / 1176). The port drew all
    // three with one green tint, which pass (a) established was a real
    // infidelity rather than a faithful collapse. See `projectileArt.ts`.
    const art = PROJECTILE_ART[GRENADE_CLASS[this.secondary?.name ?? ''] ?? 'ObjectGrenade'];
    const sprite = this.add
      .image(state.x, state.y, art.key)
      .setDisplaySize(art.width, art.height)
      .setDepth(GRENADE_DEPTH);

    this.grenades.push({
      state,
      sprite,
      // `:4084-4096` — one queue entry per variant, differing only in the
      // channel and the payload. Ice passes 0 for effectDamage, as the AS3 does.
      blast: {
        radius: this.secondaryStats.explosionRadius,
        damage: this.secondaryStats.damage,
        type: this.secondary?.explosionType ?? 'Normal',
        smallSound: false,
        effectTime: this.secondaryStats.effectTime,
        effectDamage: this.secondaryStats.effectDamage,
      },
    });
    return true;
  }

  /**
   * Advances every grenade and detonates the ones whose fuse has run out.
   *
   * Position is integrated *before* the decay, matching `:1810` sitting above
   * the grenade branch — so a frame sets out at the previous frame's speed.
   */
  private updateGrenades(deltaMs: number): void {
    if (this.grenades.length === 0) return;

    const frames = (deltaMs / 1000) * 30;
    const surviving: typeof this.grenades = [];

    for (const entry of this.grenades) {
      const walled = bounceGrenade(moveGrenade(entry.state, frames), {
        roomWidth: this.roomWidth,
        roomHeight: this.roomHeight,
      });

      const ticked = tickGrenade(walled, frames);
      if (ticked.detonated) {
        this.spawnExplosion({ ...entry.blast, x: ticked.state.x, y: ticked.state.y });
        entry.sprite.destroy();
        continue;
      }

      entry.state = ticked.state;
      entry.sprite
        .setPosition(ticked.state.x, ticked.state.y)
        .setRotation(Phaser.Math.DegToRad(ticked.state.spin));
      surviving.push(entry);
    }

    this.grenades = surviving;
  }

  /**
   * Throws an Ice Ball or a Lava Ball — `:4174-4200`.
   *
   * The generation counter is bumped **here**, once per throw, and never
   * touched again by the trail this throw lays. That is the whole of the ice
   * dedup rule: `groundHazard.ts` compares an enemy's stamp against this
   * counter's live value, so bumping it re-arms every ice patch on the floor,
   * including ones an earlier throw left behind.
   */
  private throwBall(): boolean {
    if (!this.secondaryStats || !this.secondary) return false;

    const type: HazardType = this.secondary.name === 'Lava Ball' ? 'Lava' : 'Ice';
    if (type === 'Ice') this.iceTrailId += 1;

    const state = throwBall({
      type,
      tankX: this.player.x,
      tankY: this.player.y,
      towerRotation: this.player.towerRotationDegrees,
      damage: this.secondaryStats.damage,
      explosionRadius: this.secondaryStats.explosionRadius,
      // One field, two meanings, from two different tracks: ice's is the freeze
      // its blast *and* every patch carry (`:1790`), lava's is the trail's
      // damage per second (`:1796`). They never coexist on one ball, so naming
      // the field for either would mislead about the other — `BallState.payload`
      // says so at the type.
      payload: type === 'Ice' ? this.secondaryStats.effectTime : this.secondaryStats.effectDamage,
      trailLife: this.secondaryStats.duration,
    });

    // The thrown ball itself is a `BulletIceball` / `BulletLavaball`.
    const ballArt = PROJECTILE_ART[type === 'Ice' ? 'BulletIceball' : 'BulletLavaball'];
    const sprite = this.add
      .image(state.x, state.y, ballArt.key)
      .setDisplaySize(ballArt.width, ballArt.height)
      .setDepth(GRENADE_DEPTH);

    this.balls.push({ state, sprite, trailSince: BALL_TRAIL_SPACING });
    return true;
  }

  /**
   * Flies every ball, laying a patch every `BALL_TRAIL_SPACING` units.
   *
   * `:1784-1810` lays one on every frame; this spaces them, which is a
   * declared divergence — see `ball.ts`. The **first** patch is still laid
   * unconditionally before the first move, so the trail starts at the muzzle
   * rather than a spacing-length out, which is where the AS3 puts it.
   */
  private updateBalls(deltaMs: number): void {
    if (this.balls.length === 0) return;

    const frames = (deltaMs / 1000) * 30;
    const surviving: typeof this.balls = [];

    for (const entry of this.balls) {
      // The muzzle patch, once per ball: `trailSince` starts at Infinity so
      // the first pass is always due, and every later one waits for distance.
      const { due, carry } = trailDue(entry.trailSince);
      if (due) {
        this.layHazard(entry.state);
        entry.trailSince = carry;
      }

      const before = { x: entry.state.x, y: entry.state.y };
      const moved = advanceBall(entry.state, frames);
      entry.trailSince += Math.hypot(moved.x - before.x, moved.y - before.y);
      const hit = this.enemies.find(
        (enemy) =>
          enemy.targetable &&
          Math.hypot(moved.x - enemy.x, moved.y - enemy.y) < enemy.radius + moved.radius,
      );

      if (hit || ballIsOutOfBounds(moved, { width: this.roomWidth, height: this.roomHeight })) {
        if (hit) this.detonateBall(moved);
        entry.sprite.destroy();
        continue;
      }

      entry.state = moved;
      entry.sprite.setPosition(moved.x, moved.y);
      surviving.push(entry);
    }

    this.balls = surviving;
  }

  /**
   * The blast a ball leaves on contact — `:5893-5896` for ice.
   *
   * Ice queues its explosion by hand because it is excluded from *both* generic
   * routes: `explosion = false` (`:4187`) keeps it out of the automatic blast
   * path, and `:5917` then names `BulletIceball` in the exclusion list of the
   * direct-damage path that flag would otherwise select. So the ball itself
   * deals no contact damage at all, and everything it does to the enemy it
   * touched arrives through this explosion.
   *
   * Lava sets `explosion = true` (`:4195`) and takes the ordinary path, which is
   * why this is one method with no branch: the queue entry is the same shape.
   */
  private detonateBall(state: BallState): void {
    this.spawnExplosion({
      x: state.x,
      y: state.y,
      radius: state.explosionRadius,
      damage: state.damage,
      type: state.type === 'Ice' ? 'Ice' : 'Normal',
      smallSound: false,
      // `:5895` passes 0 for effectDamage — the freeze is the payload.
      effectTime: state.type === 'Ice' ? state.payload : undefined,
      effectDamage: 0,
    });
  }

  /** Drops one patch under a ball — `:1786-1808`. */
  private layHazard(state: BallState): void {
    const hazard = createHazard({
      type: state.type,
      x: state.x,
      y: state.y,
      trailLife: state.trailLife,
      payload: state.payload,
    });

    // `ObjectGroundIce` / `ObjectGroundLava`. Sized by the patch's own live
    // radius rather than the art's authored size: a lava patch **grows**
    // (`:7057`), so its clip is scaled at runtime in the original too, and a
    // fixed authored size would freeze it.
    // `:1806` — one of three frames at random, plus a random rotation. Not an
    // animation: the AS3 pins the frame with `gotoAndStop` and leaves it, so
    // this is scatter for a field of patches rather than motion.
    const hazardVariants =
      PROJECTILE_VARIANTS[hazard.type === 'Ice' ? 'ObjectGroundIce' : 'ObjectGroundLava'];
    const hazardArt = hazardVariants[Math.floor(Math.random() * hazardVariants.length)];
    const sprite = this.add
      .image(hazard.x, hazard.y, hazardArt.key)
      .setRotation(Math.random() * Math.PI * 2)
      .setDisplaySize(hazard.radius * 2, hazard.radius * 2)
      .setDepth(HAZARD_DEPTH);

    this.hazards.push({ hazard, sprite });
  }

  /**
   * Ages every patch and applies it to whatever is standing in it — `:6197`,
   * `:7050`.
   *
   * The two hazards deliberately dedup differently, and this is the one place
   * both shapes are visible: lava keeps a `Set` cleared each sweep, ice compares
   * the enemy's stamp against the live generation counter. Neither rule would be
   * correct for the other weapon.
   */

  /**
   * Scatters the level's background props — `createBackground` (`:1102`).
   *
   * Everything about *where* they go comes from `backgroundProps.ts`, driven by
   * `PM_PRNG` seeded from `LevelSpec.seed`. This method only draws the answer.
   *
   * The art is a placeholder: the 21 `BGObject*` clips are embedded in
   * `assets.swf` and have not been extracted, so each prop is a tinted dot
   * sized by its own scale draw. **What is real is the frame count** — the
   * variant `stopAt` picked is resolved and rendered as opacity, so the draw is
   * exercised rather than silently discarded. Owed: the real clips, ~100 frames
   * across them, which is a scoped-but-unbuilt extraction step. When they land,
   * `displayFrame` is the only thing that needs to change here.
   */
  private spawnBackgroundProps(): void {
    const spec = this.levelSpec;
    if (!spec) return;

    const { props } = layoutLevelProps({
      seed: spec.seed,
      roomWidth: this.roomWidth,
      roomHeight: this.roomHeight,
      theme: spec.theme,
    });

    for (const prop of props) {
      // `:3551` picks the variant; Flash clamps a `gotoAndStop` past the end of
      // the clip, so `displayFrame` caps it at what the art actually has. The
      // arithmetic keeps the AS3's number — see `RedBloodCell`.
      const frame = displayFrame(prop.type, spec.theme, prop.frame);
      const shape = propShape(prop.type, spec.theme, frame);
      const key = shape === undefined ? undefined : `prop-${shape}`;
      const known = key !== undefined && this.textures.exists(key);

      // `:3529` — the draw is mapped per type, never used raw, and the sprite
      // is drawn at its own authored size. Getting either wrong makes props
      // both the wrong size and the wrong shape, and under-removes in the
      // collision pass, which reads the rendered dimensions.
      const scale = propScale(prop.type, prop.scale);
      const [w, h] = shapeSize(shape);

      const image = this.add
        .image(prop.x, prop.y, known && key ? key : 'particle-dot')
        .setRotation(Phaser.Math.DegToRad(prop.rotation))
        .setDepth(PROP_DEPTH);

      if (known) {
        image.setDisplaySize(w * scale, h * scale);
      } else {
        // No clip for this type/theme — an obvious dot rather than a plausible
        // wrong prop. Nothing reaches this today.
        image.setDisplaySize(24 * scale, 24 * scale).setTint(0x6b5a44).setAlpha(0.5);
      }
    }
  }


  /**
   * Advances the particle layer — `handleParticles` (`:6960`).
   *
   * Called unconditionally, including after the level has resolved. See the
   * call site for why that placement is the specification rather than a detail.
   */

  /**
   * Scatters a drop — `spawnMoney` (`:352`).
   *
   * A zero or negative amount is the ordinary case, not an error: contact
   * kills, Flag levels and a drop taken on the frame the tank died all resolve
   * to nothing.
   */
  private dropCoins(amount: number, x: number, y: number, distance: number): void {
    if (amount <= 0) return;

    const made = spawnMoney({
      amount,
      x,
      y,
      // `:626` — a kill drop launches; only the flag reward passes false.
      move: true,
      distance,
      evenRing: this.levelSpec?.mode === 'Flag',
      radiusFor: coinRadius,
    });
    this.coins = [...this.coins, ...made];

    for (const coin of made) {
      /*
       * ── Divergence: a currency badge, not the extracted coin art ──
       *
       * `MONEY_CLIPS` draws the AS3's disc plus a numeral *shape* per
       * denomination — fifteen hand-authored frames where the digits are
       * paths. Replaced by request with a circle carrying the figure as text,
       * so a drop says `$25` in the same green the HUD and the shop use rather
       * than in a glyph a player has to learn.
       *
       * The clip is still consulted for its **size**, which is also what
       * `coinRadius` feeds the pickup test — so the badge is exactly as big as
       * the thing the tank collides with, and a 1 stays smaller than a 1000.
       * Reading the size from one place keeps the drawn circle and the hitbox
       * from drifting apart.
       */
      const clip = MONEY_CLIPS[coin.value];
      const size = clip?.size ?? coin.radius * 2;
      const container = this.add.container(coin.x, coin.y).setDepth(MONEY_DEPTH);

      // A solid gold disc, no stroke. Drawn rather than an image: it is one
      // shape at fifteen sizes, and an authored asset per denomination is what
      // this replaces.
      container.add(this.add.circle(0, 0, size / 2, MONEY_BADGE_FILL, MONEY_BADGE_ALPHA));

      /*
       * `Text`, not `BitmapText`: the figure is fixed for the life of the
       * coin, so it rasterises once. `docs/PORTING.md` reserves `BitmapText` for
       * text that changes every frame, which this is the opposite of.
       *
       * Sized off the badge so the longest figure still fits — `$1000` is five
       * characters on the largest disc, and the divisor is what keeps it
       * inside the disc rather than a fixed point size that overflows the
       * small denominations.
       *
       * ── Why it was blurry, and what the oversample does ────────────────
       * `fontSize` is in **design units**, and `Text` rasterises one texture
       * pixel per unit. The camera then magnifies the world — 2 render pixels
       * per design unit on an ordinary 1280-wide window, more on a phone — so
       * a 7-unit figure was drawn into a 7-pixel-tall texture and blown up.
       * Nothing about the geometry was wrong; there were not enough pixels in
       * the texture to begin with, which is what "blurry" is.
       *
       * So the figure is built at `MONEY_FIGURE_OVERSAMPLE` times its intended
       * size and the sprite is scaled back down by the same factor. **Entirely
       * local**: a bigger font on one `Text`, undone by that `Text`'s own
       * scale. Nothing reads `camera.zoom`, and nothing touches `game.scale`
       * or the renderer — see `MONEY_FIGURE_OVERSAMPLE` for why that
       * independence is worth a fixed factor.
       */
      const figure = this.add
        .text(0, 0, `$${coin.value}`, {
          // The face by name, not `var(--font-display)`: this string goes to
          // the canvas 2D `font` property, which knows nothing about CSS
          // custom properties and would silently fall back to the default.
          fontFamily: '"SWFMainFont", sans-serif',
          fontSize: `${Math.max(MONEY_FIGURE_MIN, Math.round(size * MONEY_FIGURE_SCALE)) * MONEY_FIGURE_OVERSAMPLE}px`,
          color: MONEY_BADGE_TEXT,
        })
        .setOrigin(0.5);

      /*
       * Measured, then fitted — `figureFit` in `items/money.ts`.
       *
       * `displayWidth` is real metrics off the rasterised text, so this holds
       * for any denomination and any face rather than depending on an assumed
       * character width. It is measured at the oversampled size, so it is
       * divided back down before being compared against the disc — feeding the
       * raw figure in would make every coin think it overflowed by 3x.
       *
       * The final scale carries both: the fit, and undoing the oversample.
       */
      const fit = figureFit(figure.displayWidth / MONEY_FIGURE_OVERSAMPLE, size);
      figure.setScale(fit / MONEY_FIGURE_OVERSAMPLE);

      container.add(figure);

      this.coinSprites.push(container);
    }
  }

  /**
   * Moves and collects coins — `handleMoney` (`:2130`).
   *
   * Runs outside the level-done gate (`:2840`), which is the entire reason the
   * handover wait works: after the last enemy dies the player can still drive
   * around picking coins up, and the results screen holds until the floor is
   * clear. See `waves/levelDoneGate.ts`.
   */
  private updateCoins(deltaMs: number): void {
    if (this.coins.length === 0) return;

    // 30, matching every other frame conversion in this scene.
    const frames = (deltaMs / 1000) * 30;
    const tank = { x: this.player.x, y: this.player.y, radius: this.player.radius };
    const bounds = { roomWidth: this.roomWidth, roomHeight: this.roomHeight };

    const surviving: Coin[] = [];
    const survivingSprites: Phaser.GameObjects.Container[] = [];
    let banked = 0;

    for (let i = 0; i < this.coins.length; i += 1) {
      const sprite = this.coinSprites[i];
      const step = tickCoin(this.coins[i], tank, bounds, frames);

      if (!step.coin) {
        banked += step.collected;
        sprite?.destroy();
        continue;
      }
      sprite?.setPosition(step.coin.x, step.coin.y);
      surviving.push(step.coin);
      if (sprite) survivingSprites.push(sprite);
    }

    this.coins = surviving;
    this.coinSprites = survivingSprites;

    if (banked > 0) {
      this.currency += banked;
      getSoundManager(this)?.queue('Coin');
      GameEvents.emit('currency:earned', { amount: banked, total: this.currency });
    }
  }


  /**
   * Draws both on-enemy indicators — `:2478` and `:2279`.
   *
   * Outside the level-done gate, as the AS3 has them (`:2835`-`:2836`), so a
   * bomb still counts down visibly under the results screen.
   */
  private updateIndicators(): void {
    // `:2492` — count the hosts first, then size the pool to match. Markers are
    // not owned by enemies; they are handed out each frame.
    const hosts = this.enemies.filter((enemy) => enemy.status.gotBomb);

    while (this.bombMarkers.length < hosts.length) {
      this.bombMarkers.push(
        this.add.image(0, 0, `unit-${BOMB_MARKER_FRAMES[0]}`).setDepth(INDICATOR_DEPTH),
      );
    }
    while (this.bombMarkers.length > hosts.length) {
      this.bombMarkers.pop()?.destroy();
    }

    hosts.forEach((enemy, i) => {
      const marker = this.bombMarkers[i];
      const view = bombIndicatorView({
        radius: enemy.radius,
        bombTimer: enemy.status.bombTimer,
        bombTimerMax: enemy.status.bombTimerMax,
        isBoss: enemy.enemyLevel === 'B',
      });
      marker
        .setTexture(`unit-${BOMB_MARKER_FRAMES[view.frame - 1]}`)
        .setPosition(enemy.x, enemy.y)
        // The authored art is 150 wide; `view.scale` is authored against that,
        // so the two multiply rather than one replacing the other.
        .setDisplaySize(150 * view.scale, 150 * view.scale)
        .setAlpha(view.alpha);
    });

    this.updateIceBlocks();

    // `:2286` — a ring whose medic has gone is removed, not reused.
    for (const [enemy, ring] of this.medicRings) {
      if (!this.enemies.includes(enemy)) {
        ring.destroy();
        this.medicRings.delete(enemy);
        continue;
      }
      ring.setPosition(enemy.x, enemy.y);
    }

    // `:3118` — created at spawn with a scale fixed from the medic's own reach.
    for (const enemy of this.enemies) {
      if (enemy.healDistance === undefined || this.medicRings.has(enemy)) continue;
      const scale = medicRingScale(enemy.healDistance);
      this.medicRings.set(
        enemy,
        this.add
          .image(enemy.x, enemy.y, `unit-${MEDIC_RING_SHAPE}`)
          .setDepth(INDICATOR_DEPTH - 1)
          .setDisplaySize(200 * scale, 200 * scale),
      );
    }

    this.handleBossLifeIndicators();
  }

  /**
   * The boss life indicators — `PartInterface.handleLifeIndicators`
   * (`:872-995`).
   *
   * A red disc under each boss, revealed as a pie wedge that grows clockwise
   * from 12 o'clock as the boss loses health. The wedge is a **mask** over the
   * real `RedCircle` art (`:926`), not a drawn approximation of it, so the
   * artwork is the original's and only the reveal is computed.
   *
   * ── Not touched: opacity ──────────────────────────────────────────────────
   * `:937-948` varies alpha for `invisible` (0.5) and `teleporting` (0), and
   * for nothing else. It is **not** tied to health, and this pass deliberately
   * leaves it alone — those flags belong to Ghost and Teleporting behaviour,
   * not to this indicator.
   */
  private handleBossLifeIndicators(): void {
    const mode = this.levelSpec?.mode ?? 'Normal';

    // `:986-992` — an indicator whose boss has gone is removed, not reused.
    for (const [enemy, ring] of this.bossLifeRings) {
      if (!this.enemies.includes(enemy)) {
        ring.disc.destroy();
        ring.mask.destroy();
        this.bossLifeRings.delete(enemy);
      }
    }

    for (const enemy of this.enemies) {
      if (!wantsIndicator(mode, enemy.enemyLevel)) continue;

      let ring = this.bossLifeRings.get(enemy);
      if (!ring) {
        // `:918-926` — the mask is a Shape the disc is masked *by*, so it is
        // never itself drawn.
        const mask = this.make.graphics({}, false);
        const disc = this.add
          .image(enemy.x, enemy.y, `unit-${RED_CIRCLE_SHAPE}`)
          // `PartGameArea.as:329` — `bossHealthLayer` sits directly above
          // `enemyLayer` (enemies are depth 8) and below everything else.
          .setDepth(8.5);
        disc.setMask(mask.createGeometryMask());
        ring = { disc, mask };
        this.bossLifeRings.set(enemy, ring);
      }

      // `:934-935` — the indicator follows the boss every frame.
      ring.disc.setPosition(enemy.x, enemy.y);

      // `:966-969` — `ShrinkingB` re-reads its radius each frame because that
      // boss shrinks as it is damaged. `Enemy.radius` is the live field
      // `enemyBodies` writes, so reading it here is that behaviour for every
      // type at no cost, rather than a special case that could go stale.
      const scale = discScale(enemy.radius);
      ring.disc.setDisplaySize(
        RED_CIRCLE_ART_RADIUS * 2 * scale,
        RED_CIRCLE_ART_RADIUS * 2 * scale,
      );

      // `:975-983` — redraw the wedge from 270 degrees, clockwise, closed to
      // the centre.
      const end = wipeEndDegrees(enemy.health, enemy.maxHealth);
      ring.mask.clear();
      if (end > WIPE_START_DEGREES) {
        ring.mask.fillStyle(0xffffff, 1);
        ring.mask.slice(
          enemy.x,
          enemy.y,
          enemy.radius,
          Phaser.Math.DegToRad(WIPE_START_DEGREES),
          Phaser.Math.DegToRad(end),
          false,
        );
        ring.mask.fillPath();
      }
    }
  }


  /**
   * Drives the tutorial — `PartTutorial.update` (`:428`).
   *
   * Outside the level-done gate, like the particles and the money: `Objective`
   * ends on `levelDone`, so gating this would stop the step that is waiting for
   * the very thing that just happened.
   */

  /**
   * Fades the tank's red hit flash — `:2795-2803`.
   *
   * The AS3 clears the tint outright at zero rather than tinting by zero;
   * `damageTintStrength` returns 0 there and `setTintFill` is skipped, which is
   * the same thing to the renderer.
   */
  private updateDamageTint(deltaMs: number): void {
    const frames = (deltaMs / 1000) * 30;
    const strength = damageTintStrength(this.damageIndicator);
    this.player.setDamageTint(strength);
    this.damageIndicator = tickDamageIndicator(this.damageIndicator, frames);
  }

  private updateTutorial(deltaMs: number): void {
    const profile = this.profile.tutorial;
    if (!profile.on || profile.completed) return;

    const frames = (deltaMs / 1000) * 30;
    this.tutorialFrames = frames;
    const wave = this.wave;

    // `:443` — entry conditions are evaluated every frame, whether or not a
    // step is showing.
    this.profile.setTutorial(
      addTutorialsToQueue(profile, {
        levelMode: this.levelSpec?.mode ?? 'Normal',
        currentWorldAndLevel: [this.world, this.level],
        reloadTimeSecondary: this.secondaryFiring.reloadTime,
        equippedWeapons: this.profile.loadout.equippedWeapons,
        movementKeyHeld: this.tutorialMovementHeld,
        // `PartGameArea.enemyStrengthTrigger`/`WeaknessTrigger` are not ported.
        // False rather than a guess: `Strength` and `Weakness` are timer-only
        // steps, so leaving them unqueued costs nothing but the two hints.
        // Not ported yet.
        enemyStrengthTrigger: false,
        enemyWeaknessTrigger: false,
      }),
    );

    if (this.tutorialStep === null) {
      const taken = takeNextTutorial(this.profile.tutorial);
      if (!taken.tutorial) return;
      this.profile.setTutorial(taken.state);
      this.tutorialStep = beginStep(taken.tutorial);
      this.tutorialAlpha = 0;
      this.tutorialFading = 'in';
      this.showTutorialPanel(taken.tutorial);
      // `:399` — one per step, as it appears.
      getSoundManager(this)?.queue('Tutorial');
      return;
    }

    const result = tickStep(this.tutorialStep, {
      ...createDefaultExitContext(),
      movementKeyHeld: this.tutorialMovementHeld,
      firePressed: this.firePressed,
      secondaryPressed: this.secondaryPressed,
      enemiesKilled: this.kills,
      flagsTaken: wave ? Math.max(0, this.flagsAtStart - wave.flagsLeft) : 0,
      levelDone: this.outcome.result !== null,
    }, frames);
    this.tutorialStep = result.step;

    // Satisfied: fade out while the follow-on timer runs.
    this.tutorialFading = result.step.continueTimer !== null ? 'out' : 'in';
    if (
      (this.tutorialFading === 'out' || result.finished) &&
      useGameStore.getState().touchHint !== null
    ) {
      GameEvents.emit('tutorial:touch-hint', { text: null });
    }
    const step = this.tutorialFading === 'in' ? 1 / TWEEN_FRAMES : -1 / TWEEN_FRAMES;
    this.tutorialAlpha = Phaser.Math.Clamp(this.tutorialAlpha + step * frames, 0, 1);
    this.drawTutorialPanel();

    if (result.finished) {
      this.profile.setTutorial(completeTutorial(this.profile.tutorial, result.step.id));
      for (const sprite of this.tutorialSprites) sprite.destroy();
      this.tutorialSprites = [];
      this.tutorialStep = null;
    }
  }

  /** Builds the panel: backdrop first, then content, on one container. */
  private showTutorialPanel(id: TutorialId): void {
    const clip = TUTORIAL_CLIPS[id];
    for (const sprite of this.tutorialSprites) sprite.destroy();
    this.tutorialSprites = [];
    if (!clip) return;

    // Written out by the HUD instead; see `touchTutorial`.
    if (useGameStore.getState().touchPlay) {
      GameEvents.emit('tutorial:touch-hint', { text: TOUCH_TUTORIAL_TEXT[id] });
      return;
    }

    // `setScrollFactor(0)` — these are screen furniture, not world objects, so
    // they must not move with the camera.
    /**
     * **Individually positioned sprites with `setDisplaySize`, not a scaled
     * container.** Four subsystems — props, coins, enemies and the tank — draw
     * art this way and all four work; the panels were the only place using a
     * container scaled by `1 / UNIT_RASTER_SCALE`, and they were the only
     * place nothing rendered.
     *
     * The dump settled it rather than a hypothesis: every value was correct
     * (alpha 1, visible, in the display list, world position (16,16), scale
     * 0.25) with nothing on screen. Rather than keep making the container
     * work, this takes the approach already proven three times. The AS3's
     * structure argues for a container — the panels *are* composed, and shape
     * 1325 is shared between Move and AimShoot — but fidelity to its display
     * hierarchy is not worth a fourth pass on an invisible panel.
     *
     * PANEL_LAYOUT_UNPORTED: the pieces stack at the panel's origin. The SVGs
     * carry no offsets and the `PlaceObject` matrices were never extracted, so
     * nothing in the port knows where inside a panel each icon belongs. The
     * backdrop is right; the contents are not laid out. Extracting the
     * matrices is the fix and it is a parser change, not a rendering one.
     */
    const sprites: Phaser.GameObjects.Image[] = [];
    for (const part of clip.parts) {
      const size = tutorialShapeSize(part.shape);
      const image = this.add
        .image(0, 0, `unit-${part.shape}`)
        .setOrigin(0, 0)
        .setDepth(TUTORIAL_DEPTH);
      // Authored size, so the 4x raster is divided exactly where every other
      // working subsystem divides it.
      if (size) image.setDisplaySize(size[0], size[1]);
      sprites.push(image);
    }
    this.tutorialSprites = sprites;
    this.tutorialParts = clip.parts;

    this.drawTutorialPanel();
  }

  /**
   * DEV-AID: publishes the panel's live render state for the look harness.
   *
   * Reading the values rather than hypothesising about them — T49 produced two
   * plausible theories and one wrong fix without ever looking at alpha,
   * position or the display list.
   */
  /**
   * Publishes the countdown panel — `PartInterface.as:303-308`.
   *
   * Emitted every frame while the countdown runs and once more on the frame it
   * expires, with `running: false`, which is what starts the fade-and-slide in
   * `Hud.tsx`. The panel is cleared with `null` when a level starts already
   * past its countdown, so a skipped one (`:288`) never flashes.
   */
  private publishCountdown(): void {
    const spec = this.levelSpec;
    if (!spec) return;

    GameEvents.emit('countdown:changed', {
      running: !this.countdown.done,
      label: countdownLabel(this.countdown.framesLeft),
      mode: modeLabel(spec.mode),
      objective: objectiveText({
        mode: spec.mode,
        totalEnemies: spec.totalEnemies,
        flagCount: spec.flagCount,
        bossAmount: this.wave?.bossAmount ?? 0,
        // 1 on every difficulty in the AS3; applied rather than assumed.
        amountMultiplier: getDifficultyProfile(this.difficulty).amount,
      }),
    });
  }

  /**
   * DEV-AID: the tank's live position in **canvas CSS pixels**, for the harness.
   *
   * `--sound-sweep` orbited the cursor around a hard-coded `(640, 400)` — the
   * screen centre of a 1280x800 window. That was close enough while the tank
   * started centred and never moved, and stopped being true the moment `L3`
   * made the sweep drive right to satisfy the tutorial gate: the tank ends up
   * near x 900 and every round was fired at where it used to be.
   *
   * ── Why the scene computes the mapping, not the harness ──────────────────
   * World -> screen needs the camera's zoom and scroll *and* the device pixel
   * ratio, because `ViewportController` sizes the backing store in device
   * pixels while `page.mouse.move` speaks CSS pixels. Doing it here means one
   * expression owns that, rather than the harness re-deriving it from three
   * exposed numbers and being subtly wrong on any dpr but 1.
   *
   * `worldView` is the visible world rect, so mapping it onto the canvas's own
   * client box collapses zoom and dpr into one ratio and needs neither.
   */
  private publishArenaDebug(): void {
    if (!import.meta.env.DEV || typeof window === 'undefined') return;

    const view = this.cameras.main.worldView;
    const canvas = this.game.canvas;
    if (!canvas || view.width === 0 || view.height === 0) return;
    const rect = canvas.getBoundingClientRect();

    const toScreen = (worldX: number, worldY: number) => ({
      x: rect.left + ((worldX - view.x) / view.width) * rect.width,
      y: rect.top + ((worldY - view.y) / view.height) * rect.height,
    });

    (window as unknown as Record<string, unknown>).__arena = {
      /**
       * DEV-AID: the minimap's live state, for T147.
       *
       * It shipped in T146 and did not appear on screen. Every reason it could
       * be invisible is a different field here — position, visibility, alpha,
       * depth, how many fills the last plan produced, and the camera transform
       * that maps a `scrollFactor(0)` object to the screen — so the cause is
       * read off rather than guessed at.
       */
      /**
       * DEV-AID: the off-screen markers, for T148.
       *
       * The minimap taught this: "it does not render" and "it renders
       * somewhere else" look identical from outside, and only the live numbers
       * separate them. Counts and the first marker's placement.
       */
      /**
       * DEV-AID: the achievement flags, the weapon that would set them, and
       * the hp the clean-run rule reads — for T214.
       *
       * "KABOOM! never unlocks" was reported twice and could not be found by
       * reading: every layer is individually correct, so the failure is in a
       * value nobody can see. These are the exact four inputs to
       * `DefensiveBombs`, plus the weapon name the flag test compares against,
       * which is a string equality across two tables.
       */
      /**
       * DEV-AID: live bullet kinds, for T216.
       *
       * The Cake burst fired on every hit rather than on the kill, and no test
       * could see it — the rule lives in the scene's collision loop, which
       * cannot be instantiated. Counting `BulletCakePiece` against enemy hp is
       * what separates "burst on impact" from "burst on death" from outside.
       */
      bullets: {
        total: this.bullets.length,
        // A fragment is a cake bullet that is not the parent round — both are
        // public getters, so this needs no widening of Bullet's internals.
        cakePieces: this.bullets.filter((b) => b.cakePieces > 0 && !b.isCakeParent).length,
        cakeParents: this.bullets.filter((b) => b.isCakeParent).length,
        impacts: this.cakeImpacts,
        bursts: this.cakeBursts,
      },
      /**
       * DEV-AID: ground-hazard count and depth, for T217.
       *
       * Two claims neither a unit test nor a frame settles alone: how many
       * patches a trail actually lays (the spacing rule is pure and tested,
       * but whether the scene *calls* it is wiring), and what depth they end
       * up at, which is the ordering bug that started this.
       */
      /**
       * DEV-AID: live particles and how many fell back to `particle-dot`, for
       * T219.
       *
       * "Fix the death particles" came with no symptom, and the two
       * possibilities look identical from a description: debris that is
       * *small* and debris that is drawing the untextured fallback because a
       * shape never loaded. Only the texture key separates them.
       */
      lastImpact: this.lastImpact,
      particles: {
        count: this.particles.length,
        untextured: this.particleSprites.filter(
          (sprite) => sprite.visible && sprite.texture.key === 'particle-dot',
        ).length,
      },
      hazards: {
        count: this.hazards.length,
        depth: this.hazards[0]?.sprite.depth ?? null,
        balls: this.balls.length,
      },
      enemyCount: this.enemies.length,
      achievements: {
        mode: this.levelSpec?.mode ?? null,
        primary: this.weapon?.name ?? null,
        hp: this.hp,
        flags: { ...this.levelFlags },
      },
      markers: {
        room: { w: this.roomWidth, h: this.roomHeight },
        view: {
          x: Math.round(this.cameras.main.worldView.x),
          y: Math.round(this.cameras.main.worldView.y),
          w: Math.round(this.cameras.main.worldView.width),
          h: Math.round(this.cameras.main.worldView.height),
        },
        apply: markersApply(
          { width: this.roomWidth, height: this.roomHeight },
          this.cameras.main.worldView,
        ),
        enemies: this.enemies.length,
        outside: this.enemies.filter(
          (e) =>
            outsideWindow(
              { x: e.x, y: e.y, halfWidth: e.radius, halfHeight: e.radius },
              this.cameras.main.worldView,
              e.teleporting,
            ).outside,
        ).length,
        enemyPool: this.enemyMarkers.length,
        enemyVisible: this.enemyMarkers.filter((m) => m.visible).length,
        first: this.enemyMarkers.find((m) => m.visible)
          ? {
              x: Math.round(this.enemyMarkers.find((m) => m.visible)!.x),
              y: Math.round(this.enemyMarkers.find((m) => m.visible)!.y),
              angle: Math.round(this.enemyMarkers.find((m) => m.visible)!.angle),
              w: Math.round(this.enemyMarkers.find((m) => m.visible)!.displayWidth * 10) / 10,
            }
          : null,
        flagVisible: this.flagMarkerSprite.visible,
        flagScale: Math.round(this.flagMarkerSprite.displayWidth * 100) / 100,
      },
      minimap: {
        x: Math.round(this.minimap.x),
        y: Math.round(this.minimap.y),
        visible: this.minimap.visible,
        alpha: this.minimap.alpha,
        depth: this.minimap.depth,
        fills: this.minimapFills,
        camera: {
          zoom: Math.round(this.cameras.main.zoom * 1000) / 1000,
          width: Math.round(this.cameras.main.width),
          height: Math.round(this.cameras.main.height),
          scrollX: Math.round(this.cameras.main.scrollX),
          scrollY: Math.round(this.cameras.main.scrollY),
        },
      },
      /**
       * `PartGameArea.countDownDone`, so the harness can wait on the real flag
       * instead of sleeping.
       *
       * It needs this because the countdown blocks `moveTank` and `tankAttack`
       * (`:2818`, `:2820`): a scripted move-and-fire inside the window
       * satisfies nothing, the tutorial's `AimShoot` never completes, and
       * `:7153` then holds spawning for the whole run. That is what made the
       * sweep measure an empty arena after T67 — correct game, wrong moment.
       */
      countDownDone: this.countdown.done,
      tank: {
        world: { x: Math.round(this.player.x), y: Math.round(this.player.y) },
        screen: toScreen(this.player.x, this.player.y),
        alive: this.outcome.result !== 'lost',
        // The turret, for `--turret`. It is a scene **sibling** rather than a
        // child of the tank, so "is it on the tank" is a real question with a
        // numeric answer — and during the countdown the answer used to be no:
        // it sat at the world origin while the body was at the spawn point.
        // Reported as its own world point plus the texture, so a run also
        // proves the *equipped* weapon's art is the one being drawn.
        turret: {
          x: Math.round(this.player.tower.x),
          y: Math.round(this.player.tower.y),
          rotationDeg: Math.round(this.player.towerRotationDegrees),
          texture: this.player.tower.texture.key,
          visible: this.player.tower.visible,
          // As drawn, not as configured — a turret stretched to a square or
          // pivoted on its texture centre reads correctly in every other field
          // and is wrong only here.
          width: Math.round(this.player.tower.displayWidth * 10) / 10,
          height: Math.round(this.player.tower.displayHeight * 10) / 10,
          originX: Math.round(this.player.tower.originX * 1000) / 1000,
          originY: Math.round(this.player.tower.originY * 1000) / 1000,
        },
      },
      /**
       * DEV-AID: every live enemy as a bare circle, for `--separation`.
       *
       * **Unsorted and unsliced, unlike `enemies`.** That list is distance-
       * sorted and cut at 24 for readability, which is exactly wrong for a
       * pairwise measurement: sorting makes an index meaningless and slicing
       * hides the crowd at the back, which is where interpenetration lives.
       * Three numbers per enemy, so a 40-enemy level costs a 120-number array
       * per sample.
       */
      /** Effects applied this frame, and by which branch — reachability. */
      separation: {
        on: this.separationOn,
        applied: this.separationApplied,
      },
      bodies: this.enemies.map((e) => ({
        x: Math.round(e.x * 100) / 100,
        y: Math.round(e.y * 100) / 100,
        r: Math.round(e.radius * 100) / 100,
        boss: e.enemyLevel === 'B',
      })),
      /**
       * Live muzzle flares, for `--sprites`.
       *
       * The flash is a particle with a ~5-frame life, so a screenshot catches
       * it only by luck and cannot say *where* it was. Its offset from the tank
       * and its own rotation are the claim — `PartGameArea.as:3962` puts it 10
       * units along the round's bearing — so those are what get reported.
       */
      /**
       * The flag item, for `--sprites`. Reported as its **texture key** rather
       * than left to a screenshot: it is 33px on a 1280px frame, and the defect
       * being fixed was a tinted `particle-dot` standing in for the real art —
       * which at that size is a coloured blob either way.
       */
      flag: this.flagMarker
        ? {
            texture: this.flagMarker.texture.key,
            tinted: this.flagMarker.isTinted,
            width: Math.round(this.flagMarker.displayWidth),
          }
        : null,
      /** The shield ring and the first spawn warning, for `--sprites`. */
      shield: this.shieldSprite
        ? {
            texture: this.shieldSprite.texture.key,
            tinted: this.shieldSprite.isTinted,
            width: Math.round(this.shieldSprite.displayWidth),
            alpha: Math.round(this.shieldSprite.alpha * 100) / 100,
          }
        : null,
      warning: (() => {
        const first = [...this.warningMarkers.values()][0];
        return first
          ? {
              texture: first.texture.key,
              tinted: first.isTinted,
              width: Math.round(first.displayWidth),
            }
          : null;
      })(),
      /**
       * Live enemy bullets, for `--sprites`. Reported as texture keys because
       * the defect being fixed was one red dot standing in for six classes —
       * and six small dots and six small sprites look the same in a frame.
       */
      enemyBullets: this.enemyBullets.slice(0, 12).map((e) => ({
        shootType: e.shootType,
        texture: e.sprite.texture.key,
        tinted: e.sprite.isTinted,
        rotationDeg: Math.round(Phaser.Math.RadToDeg(e.sprite.rotation)),
        reflected: e.state.reflected === true,
      })),
      flares: this.particles
        .filter((p) => p.type.startsWith('MuzzleFlare'))
        // The **newest** four, not the oldest. Particles are appended, and
        // `?flarehold=` can keep a dozen alive at once — a run that read the
        // head of this list measured a flare from the previous turret angle
        // and reported the wrong bearing with total confidence.
        .slice(-4)
        .map((p) => ({
          type: p.type,
          dx: Math.round((p.x - this.player.x) * 10) / 10,
          dy: Math.round((p.y - this.player.y) * 10) / 10,
          rotationDeg: Math.round(p.rotation),
          // The anchor the sprite is actually drawn with. `dx/dy` say where the
          // flare's *position* is; without the origin they cannot say whether
          // that position is its base or its middle, which is the whole
          // difference between a flare on the barrel and one buried in the tank.
          originX: PARTICLE_ANCHORS[p.type]?.originX ?? 0.5,
        })),
      /**
       * Live enemies, nearest first, in the same screen space as the tank.
       *
       * Exposed because centring the orbit was necessary and **not
       * sufficient**: a fixed-radius ring in a sparse arena connects only by
       * luck. Measured — two consecutive sweeps on the identical build gave
       * 32 names with 3 of 6 impact sounds and 27 with none, and the good run's
       * gain came entirely at the Magic Cannon pairing, which *homes* and lands
       * without being aimed. Aiming at a real target is what makes the impact
       * half of the manifest reachable at all.
       *
       * Capped: the dev arena holds sixty, and the harness only ever needs the
       * closest handful.
       */
      enemies: [...this.enemies]
        .filter((e) => e.active)
        .map((e) => ({
          screen: toScreen(e.x, e.y),
          distance: Math.hypot(e.x - this.player.x, e.y - this.player.y),
          // Health and boss flag, for `--boss-life`. The boss indicator is a
          // *mask* over a fixed disc, so its bounds never change and a
          // screenshot cannot tell a working wipe from one stuck full or
          // empty. The harness reads the HP fraction instead and checks the
          // frames against the formula.
          health: e.health,
          maxHealth: e.maxHealth,
          enemyLevel: e.enemyLevel,
          // `enemyType` and `radius` are for `--boss-life --shrink`. The disc
          // is sized from the live radius every frame (`discScale`), so a run
          // on a `Shrinking` boss has to be able to *report* the radius falling
          // rather than leave it to be inferred from a frame — a disc that
          // stopped tracking radius photographs as a plausible red wedge.
          //
          // **`enemyType`, emphatically not `type`.** `Enemy` extends
          // `Phaser.GameObjects.Container` (`Enemy.ts:158`), so `e.type` is
          // Phaser's own GameObject tag and reports `"Container"` for every
          // enemy in the game. It reads like a species and is not one — the
          // first version of this projection shipped it and logged
          // `Container hp 450/750` for a `Shrinking` boss.
          enemyType: e.enemyType,
          radius: e.radius,
          // World position and heading, for `--walls`. Wall contact is a
          // statement about **room** coordinates, and `screen` is already
          // camera-transformed — measuring bounces off it would fold the
          // camera's motion into the result.
          x: e.x,
          y: e.y,
          rotation: Phaser.Math.RadToDeg(e.rotation),
          // Stable across frames — see `arenaDebugId`. Without it the harness
          // cannot tell one enemy's samples apart from another's.
          id: arenaDebugId(e),
          // Appearance, for `--hits`. Both are needed together: the T114 report
          // described "loses opacity **or** turns grey", and only reading alpha
          // and tint on the same sample can say which moved.
          alpha: e.alpha,
          tint: e.debugTint.tinted ? e.debugTint.value : null,
        }))
        .sort((a, b) => a.distance - b.distance)
        // Raised from 8 to 24 for `--walls`. With the tank cornered and
        // enemies accumulating, a Boss level put eight ordinary enemies closer
        // than the boss, so the boss fell outside the window and the harness
        // reported `types=Basic,Fast` and zero boss wall contacts on 1-9 — a
        // clean, plausible, entirely wrong "the boss branch never ran".
        // Distance order is unchanged, so modes that take the nearest are not
        // affected.
        .slice(0, 24),
      // The visible world rect, so the harness can pick an orbit radius that
      // stays on screen rather than guessing one in world units.
      worldView: {
        x: Math.round(view.x),
        y: Math.round(view.y),
        width: Math.round(view.width),
        height: Math.round(view.height),
      },
      canvas: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      // The room's own size, for `--walls`. Wall contact is `x <= radius` or
      // `x >= roomWidth - radius`, so the harness cannot locate a wall without
      // it — and `worldView` above is the *camera*, which on most levels is
      // smaller than the room.
      room: { width: this.roomWidth, height: this.roomHeight },
    };
  }

  /**
   * DEV-AID: records every spawn placement for `npm run look -- --countdown`.
   *
   * The countdown changes *where* enemies come from, and that is invisible to a
   * screenshot and to any unit test of the scene. `--countdown` runs one seeded
   * level twice and diffs these lists, so the off-camera/edge split is measured
   * rather than described.
   *
   * Same shape as `__tutorialPanel`: DEV-only, window-only, append-only.
   */
  private recordSpawnDebug(
    placement: { x: number; y: number; wall: number; offCamera: boolean },
    countDownDone: boolean,
  ): void {
    if (!import.meta.env.DEV || typeof window === 'undefined') return;
    const store = window as unknown as Record<string, unknown>;
    const list = (store.__spawns as unknown[] | undefined) ?? [];
    list.push({
      x: Math.round(placement.x),
      y: Math.round(placement.y),
      wall: placement.wall,
      offCamera: placement.offCamera,
      countDownDone,
      // Relative to the first update, not the game clock.
      atMs: Math.round(this.time.now - this.levelStartedAtMs),
      // The countdown's own progress, so a reader never has to infer it from
      // wall time — the two diverge while `create()` is still running.
      framesLeft: Math.round(this.countdown.framesLeft),
    });
    store.__spawns = list;
  }

  private publishTutorialDebug(): void {
    if (!import.meta.env.DEV || typeof window === 'undefined') return;
    const first = this.tutorialSprites[0];
    (window as unknown as Record<string, unknown>).__tutorialPanel = first
      ? {
          step: this.tutorialStep?.id ?? null,
          alpha: first.alpha,
          visible: first.visible,
          x: first.x,
          y: first.y,
          depth: first.depth,
          displaySize: [first.displayWidth, first.displayHeight],
          count: this.tutorialSprites.length,
          textures: this.tutorialSprites.map((s2) => s2.texture?.key ?? 'none'),
          // The texture-manager check, allowed as the single follow-up.
          textureExists: (TUTORIAL_CLIPS[this.tutorialStep?.id ?? '']?.parts ?? []).map(
            (part) => {
              const key = `unit-${part.shape}`;
              const t = this.textures.exists(key) ? this.textures.get(key) : null;
              return [key, t !== null, t ? t.source[0]?.width : 0, t ? t.source[0]?.height : 0];
            },
          ),
          cameraScroll: [this.cameras.main.scrollX, this.cameras.main.scrollY],
          cameraZoom: this.cameras.main.zoom,
        }
      : { step: this.tutorialStep?.id ?? null, panel: null };
  }


  private drawTutorialPanel(): void {
    const step = this.tutorialStep;
    if (this.tutorialSprites.length === 0 || !step) return;

    // The live viewport bottom, not the AS3's frozen 480 — see `tutorialArt`.
    // **World space, converted from the screen anchor every frame.**
    //
    // `setScrollFactor(0)` is the confirmed cause of the panels never
    // rendering: the identical rect draws fine in world space at the
    // same depth and fails with a zero scroll factor, on this camera — which
    // runs a negative `scrollX` at `zoom` 2 over a 640-unit design width.
    // Every other subsystem in this scene draws in world space; this was the
    // only exception, and the only thing invisible.
    //
    // `worldView` is the live visible rect, so the panel keeps its screen
    // position as the camera moves without relying on a scroll factor.
    const view = this.cameras.main.worldView;
    const screen = panelPosition(step.id, view.height);
    const anchor = { x: view.x + screen.x, y: view.y + screen.y };
    // Re-rolled on whole AS3 frames — see `tutorialArt`. The panel is only
    // still-ish at alpha 1; the shake belongs to the fade.
    const jitter = jitterOffset(this.tutorialAlpha, this.tutorialJitter, this.tutorialFrames);
    this.tutorialJitter = jitter.state;
    const { dx, dy } = jitter;
    // Each part at its own offset from the panel origin — the matrices, not a
    // shared position. Before T56 they all drew at the origin and overlapped.
    this.tutorialSprites.forEach((sprite, i) => {
      const part = this.tutorialParts[i];
      sprite
        .setPosition(anchor.x + dx + (part?.x ?? 0), anchor.y + dy + (part?.y ?? 0))
        .setAlpha(this.tutorialAlpha);
    });
    this.publishTutorialDebug();
  }


  /**
   * One enemy's separation pairs — the inner half of `:5174-5221`.
   *
   * ── Ordered pairs, and why this is not `for (j = i + 1)` ──────────────────
   * The AS3 runs `iii` over **every** other enemy, so each unordered pair is
   * visited twice with the roles swapped. That is load-bearing rather than
   * wasteful: two ordinary enemies nudge each other 0.5 on their own visit, so
   * the pair separates by 1.0 a frame. Halving the loop halves the rate.
   *
   * The broad phase is also direction-dependent — see `enemySeparation.ts` —
   * so 17.2% of overlapping pairs are visible to only one of the two orderings.
   * Skipping either direction drops real collisions.
   *
   * ── Cost ─────────────────────────────────────────────────────────────────
   * O(n^2) with no spatial index, exactly as the original. Measured on the
   * busiest level this port has rather than assumed — the early exits carry it: the broad phase rejects on two
   * comparisons before any square root, and `separationBetween` is called at
   * most `n - 1` times per enemy.
   */
  /** Read once per scene — see `devSeparationEnabled`. Always true in a build. */
  private readonly separationOn = devSeparationEnabled();

  /**
   * DEV-AID: how many separation effects the last frame actually applied.
   *
   * Reachability, not behaviour. `--separation`'s aggregate moved the wrong way
   * on its first controlled run, and the first question that has to be settled
   * is whether the loop runs at all — this project's signature failure is a
   * correct module nothing calls. A share-of-overlapping-pairs figure cannot
   * distinguish "wired and weak" from "not wired".
   */
  private separationApplied = 0;

  /** Applied once, when two bosses are alive — see `devBossPair`. */
  private bossPairPlaced = false;
  private readonly bossPairPoint = devBossPair();

  private forceBossPair(): void {
    if (!this.bossPairPoint || this.bossPairPlaced) return;
    const bosses = this.enemies.filter((e) => e.enemyLevel === 'B');
    if (bosses.length < 2) return;

    const [a, b] = bosses;
    // Overlapping by construction: centres one radius apart, well inside the
    // sum of the two radii, so the narrow phase fires on the next pass.
    a.placeAt(this.bossPairPoint.x, this.bossPairPoint.y);
    b.placeAt(this.bossPairPoint.x + a.radius, this.bossPairPoint.y);
    this.bossPairPlaced = true;
  }

  private separateEnemy(enemy: Enemy): void {
    if (!this.separationOn) return;
    const subject = enemy.separationBody;
    // A teleporting *subject* is skipped wholesale: `:5367` gates the whole
    // movement block on it, so an enemy mid-hop neither pushes nor integrates.
    if (enemy.teleporting) return;

    for (const other of this.enemies) {
      if (other === enemy) continue;

      const effect = separationBetween(subject, other.separationBody);
      if (effect.kind === 'none') continue;

      enemy.applySeparation(effect);
      this.separationApplied += 1;
      /*
       * -- There is no enemy-collision sound any more ----------------
       *
       * `:5197` queues `BossCollision` on every visit, and the AS3 gets away
       * with it: its boss push is an impulse, so a pair is thrown apart in
       * about 35 ms at 30 fps and the contact lasts a handful of frames.
       *
       * **T263 removed that impulse.** Bosses now depenetrate and *slide*, so
       * contact is sustained rather than momentary -- and a per-visit sound
       * became a per-frame sound, at up to 144 a second. The queue dedupes
       * within a frame, which is exactly the wrong granularity: it stops one
       * pair sounding twice from the two orderings and does nothing about the
       * next frame. Reported as a deafening noise, which is what 144 stacked
       * copies of a collision sample is.
       *
       * Removed outright rather than throttled, by request: enemies bumping
       * into each other are silent. A cooldown would have been the other
       * answer and is not what was asked for -- if it is ever wanted, the
       * contact point and the 200-unit hearing margin are in the history of
       * this file, and `onScreenGate.ts` still documents the gate.
       */
      // The subject's position may have moved, so later pairs measure from
      // where it is now — the AS3 reads `theEnemy.x` fresh on every iteration.
      subject.x = enemy.separationBody.x;
      subject.y = enemy.separationBody.y;
    }
  }

  private updateParticles(deltaMs: number): void {
    this.particles = advanceParticles(this.particles, (deltaMs / 1000) * 30);

    // Sprites are pooled by index: the array only ever shrinks within a frame,
    // so a stale tail is hidden rather than destroyed and rebuilt each tick.
    for (let i = 0; i < this.particleSprites.length; i += 1) {
      const particle = this.particles[i];
      const sprite = this.particleSprites[i];
      if (!particle) {
        sprite.setVisible(false);
        continue;
      }
      const clip = presetFor(particle.type).sprite;
      /*
       * The frame the particle chose at spawn — T232 closed T219's gap here.
       *
       * This asked for frame 1 unconditionally, which was not merely a loss of
       * variety: `PoisonBoss` *is* frame 2 (`:850`), so every boss drew the
       * ordinary puff. `particleFrame` holds the three rules; the choice is
       * made once, because `gotoAndStop` is a stop and none of these clips
       * animates.
       */
      const shape = particleShape(clip, particle.frame);
      // Flash anchors a clip at its **registration point**; Phaser defaults to
      // the centre. Identical for 33 of the 44 particle shapes, and not for the
      // muzzle flares, whose registration is the flare's flat base — drawn
      // centred, half of every flare sat behind the muzzle inside the tank.
      // `PARTICLE_ANCHORS` carries only the clips where the two differ.
      const anchor = PARTICLE_ANCHORS[clip];
      const drawn = drawnParticle(particle);
      sprite
        .setVisible(true)
        .setTexture(shape !== undefined && this.textures.exists(`particle-${shape}`)
          ? `particle-${shape}`
          : 'particle-dot')
        .setOrigin(anchor?.originX ?? 0.5, anchor?.originY ?? 0.5)
        .setPosition(drawn.x, drawn.y)
        .setRotation(Phaser.Math.DegToRad(particle.rotation))
        // Divided by the raster oversampling — see `PARTICLE_RASTER_SCALE`.
        .setScale(drawn.scale / PARTICLE_RASTER_SCALE)
        .setAlpha(drawn.alpha);
    }
  }

  /**
   * Spawns a burst — `spawnParticle` (`:718`).
   *
   * `holdFrames` is the dev-only lifetime override; see `devFlareHold`. It is
   * `0` — no change — in every production path.
   */
  private burst(input: SpawnInput, holdFrames = 0): void {
    const made = spawnParticles(input);
    this.particles = [
      ...this.particles,
      ...(holdFrames > 0 ? made.map((p) => ({ ...p, lifeTime: holdFrames })) : made),
    ];

    // Grow the pool to match; it never shrinks, so a busy frame sizes it once.
    while (this.particleSprites.length < this.particles.length) {
      this.particleSprites.push(
        this.add.image(0, 0, 'particle-dot').setDepth(PARTICLE_DEPTH).setVisible(false),
      );
    }
  }

  /**
   * The ice block on every frozen enemy — `:6326-6360`, and `:5866-5889`.
   *
   * Created on the first freeze, followed while the freeze lasts, and removed
   * on the thaw. The frame and the rotation are rolled **once**, at creation:
   * `:5888` reuses the existing block on a re-freeze and resets only its
   * alpha, so a second icicle does not reshuffle the ice already there.
   *
   * ── Why the enemy's own sprite is untouched ────────────────────────────
   * The obvious port of "frozen enemies look frozen" is a cyan tint, and the
   * AS3 does not do that. It draws a separate object on its own layer above
   * the enemy; the enemy keeps its colours and is *covered*. A tint would also
   * fight the damage flash, which already owns the sprite's tint.
   */
  private updateIceBlocks(): void {
    // Gone, or thawed — `:6354` removes the child rather than hiding it.
    for (const [enemy, block] of this.iceBlocks) {
      if (!this.enemies.includes(enemy) || !enemy.status.frozen) {
        block.destroy();
        this.iceBlocks.delete(enemy);
      }
    }

    for (const enemy of this.enemies) {
      if (!enemy.status.frozen) continue;

      let block = this.iceBlocks.get(enemy);
      if (block === undefined) {
        const frame = pickIceFrame(enemy.enemyLevel === 'B');
        block = this.add
          .image(0, 0, `unit-${ICE_BLOCK_FRAMES[frame - 1]}`)
          // Above the enemy and its bomb marker: the block covers the body.
          .setDepth(INDICATOR_DEPTH)
          // `:5878` — a fresh angle each freeze, so a crowd of frozen enemies
          // does not look stamped from one die.
          .setRotation(Math.random() * Math.PI * 2);
        this.iceBlocks.set(enemy, block);
      }

      const view = iceIndicatorView({
        radius: enemy.radius,
        frozenTimer: enemy.status.frozenTimer,
      });
      const art = ICE_BLOCK_ART[enemy.enemyLevel === 'B' ? 1 : 0];

      block
        .setPosition(enemy.x, enemy.y)
        // `setDisplaySize`, not `setScale`: the textures are rasterised at
        // `UNIT_RASTER_SCALE`, so a scale would draw the block four times too
        // large. The authored size times the view's scale is absolute.
        .setDisplaySize(art[0] * view.scale, art[1] * view.scale)
        .setAlpha(view.alpha);
    }
  }

  private updateHazards(deltaMs: number): void {
    if (this.hazards.length === 0) {
      // Still clear the shot: the freeze gate is per-frame.
      this.laserTouched = new Set();
      return;
    }

    const frames = (deltaMs / 1000) * 30;

    // The sweep answers in indices, and lava can kill while those answers are
    // applied, splicing `this.enemies`. They are resolved against this copy, so
    // a death cannot slide the next effect onto the wrong enemy.
    const swept = [...this.enemies];

    const result = sweepHazards(
      this.hazards.map((h) => h.hazard),
      swept.map((enemy) => ({
        targetable: enemy.targetable,
        x: enemy.x,
        y: enemy.y,
        radius: enemy.radius,
        trailId: enemy.status.trailId,
        isBoss: enemy.enemyLevel === 'B',
        enemyType: enemy.enemyType,
        iceMultiplier: enemy.damageMultipliers.Ice,
        fireLavaMultiplier: enemy.damageMultipliers.FireLava,
      })),
      {
        frames,
        iceTrailId: this.iceTrailId,
        // `:5574` — enemies the beam is on this frame. Same-frame and
        // per-enemy, which is why it is a set rebuilt each shot rather than
        // anything stored on the enemy.
        laserTouched: new Set(
          swept.flatMap((enemy, i) => (this.laserTouched.has(enemy) ? [i] : [])),
        ),
        // `:7083` — the patch sweep is deliberately **not** fed the beam.
        //
        // The laser does not destroy ice patches. That is settled by the
        // player's direct recollection of the original, not by measurement —
        // see B1 in `docs/DIFFERENCES.md`, which keeps the experiment that
        // would confirm it and says what to change if it ever comes back the
        // other way.
        //
        // The reading that put a beam here is worth knowing, because it is what
        // a future reader will rediscover: `:7083` gates only on
        // `currentFrame == 1` where the enemy site at `:5560` also checks
        // `canDamage`, and `canDamage` is cleared before `handleGround` runs —
        // so including it there would guarantee the branch never fired, and
        // omitting it looks like an author writing a branch he expected to
        // fire. That was known, and it is outweighed by someone having played
        // the game. **Do not re-wire this on the strength of that argument
        // alone.**
        //
        // `sweepHazards` still implements the rule and is still tested; it is
        // simply never given a beam.
        beam: null,
        // `:7078` — flames erode ice at 3 frames per frame.
        flames: this.bullets
          .filter((b) => b.isFlame)
          .map((b) => ({ x: b.x, y: b.y, radius: b.radius })),
      },
    );

    for (const index of result.removed) this.hazards[index].sprite.destroy();

    const kept = this.hazards.filter((_, i) => !result.removed.includes(i));
    kept.forEach((entry, i) => {
      entry.hazard = result.hazards[i];
      entry.sprite
        .setDisplaySize(entry.hazard.radius * 2, entry.hazard.radius * 2)
        .setAlpha(hazardAlpha(entry.hazard));
    });
    this.hazards = kept;

    for (const index of result.stamped) {
      swept[index].status.trailId = this.iceTrailId;
    }

    for (const effect of result.effects) {
      const enemy = swept[effect.enemy];
      // Killed by an earlier effect this frame.
      if (!this.enemies.includes(enemy)) continue;

      if (effect.kind === 'freeze') {
        // `:6221` has no boss divisor where the blast does, but `iceFreezes`
        // has already refused every boss, so `freeze`'s divisor is unreachable
        // here and the two spellings agree.
        // `:6232` — only on a fresh freeze. See `Enemy.freeze`.
        if (enemy.freeze(effect.frames, this.levelSpec?.mode === 'Tower')) {
          getSoundManager(this)?.queue('Freeze');
        }
        if (effect.enemyType === 'Temperamental') this.levelFlags.temperamentalFrozen = true;
        continue;
      }

      if (effect.kind === 'lavaHeal') {
        this.damageEnemy(enemy, effect.damage, true);
        continue;
      }

      // `:6261` — the burning loop again, from lava rather than a flame.
      //
      // No condition of its own, deliberately. `:6259` gates the sound,
      // `onLava = true` and the damage on one `if`, and this effect only
      // exists because `lavaAffects` (`groundHazard.ts`) passed that same
      // `if` — multiplier and `DamageAddict` exclusion included. Restating
      // either here would be a second copy of a rule that already has a home,
      // which is how `countCrowd` and `canAfford` drifted. `sweepHazards`'s
      // `burned` set is `onLava`'s per-frame dedup, so at most one of these
      // lands per enemy per frame; re-assertion comes from the enemy still
      // standing in lava next frame, which is what keeps the loop alive.
      getSoundManager(this)?.keepLoopAlive('Burning');

      this.damageEnemy(enemy, effect.damage, true);
      if (enemy.health <= 0) {
        this.removeEnemy(enemy, true);
        continue;
      }

      /*
       * `:6272` — `colorClip(theEnemy, 16711680, 0.8)` beside
       * `damageIndicator = 20`. Standing in lava flashes the enemy red, and
       * the port applied the damage without it, so lava was the one damage
       * source in the game that did nothing visible to what it hit.
       *
       * **No feedback argument, deliberately.** Every other `flashDamage` call
       * passes `impactFeedback(...)` so the colour carries strong/weak, and
       * the AS3's other sites spawn a `Strength`/`Weakness` particle to match.
       * The lava branch spawns none — it is plain red whatever the enemy's
       * resistance — so the plain call is the faithful one here.
       *
       * Survivors only: `:6263` puts the flash inside the `hp - damage > 0`
       * arm, which is the same rule the bullet sites follow with their
       * `if (!result.killed)`.
       */
      enemy.flashDamage();
    }

    // One shot, one sweep. The AS3 keeps the beam sprite alive for four frames
    // but `canDamage` lasts one (`:1701`), and `collidingWithLaser` is reset per
    // enemy every frame (`:4507`) — so nothing here should persist either.
    //
    // One shot, one sweep. `canDamage` lasts one frame (`:1701`) and
    // `collidingWithLaser` is reset per enemy every frame (`:4507`), so nothing
    // here persists.
    //
    // The half-frame skew recorded as A1 is moot while `:7083` is unwired: it
    // described the patch sweep and the freeze gate seeing beams from different
    // frames, and there is only one read now. A1 becomes live again if `:7083`
    // is ever re-wired.
    this.laserTouched = new Set();
  }

  /**
   * Runs the spawn path for a secondary's kind.
   *
   * A `switch` on the declared kind, not a chain of tests against spec shape.
   * The previous version read the shape — a count meant a fan, an explosion
   * channel meant a throw — which was already wrong for Magic Bunny, whose
   * count is a chain length. `SecondaryKind` is exhaustive, so a sixth kind is
   * a compile error here rather than a weapon that silently runs the wrong
   * spawn.
   */
  private useSecondary(kind: SecondaryKind): boolean {
    switch (kind) {
      case 'shield':
        return this.raiseShield();
      case 'thrown':
        return this.throwGrenade();
      case 'fan':
        return this.fireSpikes();
      case 'chain':
        return this.fireChainRound();
      case 'volley':
        return this.fireVolley();
      case 'trail':
        return this.throwBall();
      case 'mine':
        return this.placeMine();
    }
  }

  /**
   * Fires one chaining round — `:4233-4256`.
   *
   * `Bullet` gives any spec with `targets > 0` the whole chain-homing path
   * (`Bullet.ts:78`): the retarget search, the hit-once tracking and the
   * final-target death rule all come from the Magic Cannon's wiring. Setting
   * the count is the entire mechanic.
   */
  private fireChainRound(): boolean {
    if (!this.secondaryStats) return false;

    const stats = this.secondaryStats;
    const heading = (this.player.towerRotationDegrees * Math.PI) / 180;
    const offset = CHAIN_MUZZLE_OFFSET + CHAIN_RADIUS;

    this.bullets.push(
      new Bullet(
        this,
        {
          x: this.player.x + Math.cos(heading) * offset,
          y: this.player.y + Math.sin(heading) * offset,
          xVel: Math.cos(heading) * CHAIN_SPEED,
          yVel: Math.sin(heading) * CHAIN_SPEED,
          rotation: this.player.towerRotationDegrees,
          speed: CHAIN_SPEED,
          radius: CHAIN_RADIUS,
          damage: stats.damage,
          explosion: false,
          explosionRadius: 0,
          penetrates: false,
          bombTimer: 0,
          freezeTime: 0,
          poisonTime: 0,
          poisonDamage: 0,
          cakePieces: 0,
          // The whole mechanic — see `Bullet.ts:78`.
          targets: stats.count,
        },
        this.roomWidth,
        this.roomHeight,
        'BulletMagicBunny',
      ),
    );
    return true;
  }

  /**
   * Fires a radial burst — `:4058-4098`.
   *
   * Ordinary bullets on the shared secondary cooldown: they travel, hit, and
   * die at the border through the same paths every other round uses. The only
   * thing the fan adds is where they start and which way they point.
   */
  /**
   * Fires a volley of locked rockets — `:4108-4172`.
   *
   * Returns false when nothing on screen is targetable, which refunds the
   * cooldown (`:4169`). The only secondary that can decline, and the reason the
   * gate sits above the dispatch: the achievement flags are already set by then,
   * exactly as `:3984-3985` does it.
   */
  private fireVolley(): boolean {
    if (!this.secondaryStats) return false;

    const stats = this.secondaryStats;
    const view = this.cameras.main.worldView;
    const targets = this.enemies.map((enemy) => ({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
    }));

    // `:4116` — on screen and targetable. Measured from the tank, not from a
    // bullet: the volley picks before anything has been fired.
    const picked = nearestTargets(
      { x: this.player.x, y: this.player.y },
      targets,
      stats.count,
      (_t, i) => this.enemies[i].targetable && view.contains(this.enemies[i].x, this.enemies[i].y),
    );

    if (picked.length === 0) return false;

    for (const index of picked) {
      const target = this.enemies[index];
      const heading = Math.atan2(target.y - this.player.y, target.x - this.player.x);
      const offset = ROCKET_MUZZLE_OFFSET + ROCKET_RADIUS;

      // `:4158` — each rocket leaves aimed at its own target, not at the tower.
      const rocket = new Bullet(
        this,
        {
          x: this.player.x + Math.cos(heading) * offset,
          y: this.player.y + Math.sin(heading) * offset,
          xVel: Math.cos(heading) * ROCKET_SPEED,
          yVel: Math.sin(heading) * ROCKET_SPEED,
          rotation: (heading * 180) / Math.PI,
          speed: ROCKET_SPEED,
          radius: ROCKET_RADIUS,
          damage: stats.damage,
          explosion: true,
          explosionRadius: stats.explosionRadius,
          penetrates: false,
          bombTimer: 0,
          freezeTime: 0,
          poisonTime: 0,
          poisonDamage: 0,
          cakePieces: 0,
          targets: 0,
          seeking: true,
        },
        this.roomWidth,
        this.roomHeight,
        'BulletRocket',
      );
      rocket.magicTarget = target;
      this.bullets.push(rocket);
    }
    return true;
  }

  /**
   * Steers every locked rocket at its target — `:1762-1783`.
   *
   * No turn rate: velocity is overwritten outright, same as Magic's steer, so
   * `magicVelocity` serves both. The difference is what happens on losing the
   * target — `:1775`/`:1780` null it and there is **no search block**, so the
   * rocket keeps its last velocity and flies straight off the map.
   */
  private steerRockets(): void {
    for (const bullet of this.bullets) {
      if (!bullet.isLocked) continue;

      const target = bullet.magicTarget as Enemy | null;
      if (!target || !target.active || !target.targetable) {
        bullet.magicTarget = null;
        continue;
      }

      const { xVel, yVel } = magicVelocity(
        { x: bullet.x, y: bullet.y },
        { x: target.x, y: target.y },
        bullet.speedPerFrame,
      );
      bullet.steer(xVel, yVel);
    }
  }

  /**
   * Crazy Cheese — `:4208-4231`.
   *
   * A `fan` like the spikes, but an *arc* fan rather than a radial one: the
   * Shotgun's `tower - arc/2 + arc/(count - 1) * i`, with the same `count - 1`
   * denominator, so the outermost rounds sit on the arc's edges. Dispatched by
   * name here, exactly as `:4208` dispatches on `secondaryWeapon`, rather than
   * by sniffing which tracks the spec happens to declare.
   */
  private fireCheese(): boolean {
    if (!this.secondaryStats) return false;

    const stats = this.secondaryStats;
    const count = stats.count;
    if (count < 1) return false;

    // `arc / (count - 1)` divides by zero at a single round. The AS3 has the
    // same hole and never falls in it — the count track is [6…9] — but the
    // Shotgun's port guards it, so this does too.
    const step = count > 1 ? stats.spread / (count - 1) : 0;
    const offset = CHEESE_MUZZLE_OFFSET + CHEESE_RADIUS;

    for (let i = 0; i < count; i += 1) {
      const rotation = this.player.towerRotationDegrees - stats.spread / 2 + step * i;
      const radians = (rotation * Math.PI) / 180;

      this.bullets.push(
        new Bullet(
          this,
          {
            x: this.player.x + Math.cos(radians) * offset,
            y: this.player.y + Math.sin(radians) * offset,
            xVel: Math.cos(radians) * CHEESE_SPEED,
            yVel: Math.sin(radians) * CHEESE_SPEED,
            rotation,
            speed: CHEESE_SPEED,
            radius: CHEESE_RADIUS,
            damage: stats.damage,
            // `:4219` — no blast; `:5822` keeps it off the `dead = true` list,
            // so it passes through and tracks what it has already hit.
            explosion: false,
            explosionRadius: 0,
            penetrates: true,
            bombTimer: 0,
            freezeTime: 0,
            poisonTime: 0,
            poisonDamage: 0,
            cakePieces: 0,
            targets: 0,
          },
          this.roomWidth,
          this.roomHeight,
          'BulletCrazyCheese',
        ),
      );
    }
    return true;
  }

  private fireSpikes(): boolean {
    if (!this.secondaryStats) return false;

    // `:4208` — Crazy Cheese is a fan too, and an arc one. Split by name rather
    // than by spec shape, which is what the discriminator exists to avoid.
    if (this.secondary?.upgradeId === 'CrazyCheese') return this.fireCheese();

    const stats = this.secondaryStats;
    // Icicles carry a freeze, Poison Spikes a poison; the spec's tracks decide
    // which, so the fan needs no branch of its own.
    const freezing = this.secondary?.upgradeId === 'Icicles';

    const spikes = spawnFan({
      tankX: this.player.x,
      tankY: this.player.y,
      count: stats.count,
      damage: stats.damage,
      freezeTime: freezing ? stats.effectTime : 0,
      poisonTime: freezing ? 0 : stats.effectTime,
      poisonDamage: freezing ? 0 : stats.effectDamage,
    });

    for (const spike of spikes) {
      this.bullets.push(
        new Bullet(
          this,
          spike,
          this.roomWidth,
          this.roomHeight,
          freezing ? 'BulletIcicle' : 'BulletPoisonSpike',
        ),
      );
    }
    return spikes.length > 0;
  }

  private placeMine(): boolean {
    if (!this.secondaryStats) return false;

    this.mines.push(
      new Mine(this, placeMine(this.secondaryStats, { x: this.player.x, y: this.player.y })),
    );
    return true;
  }

  /**
   * Draws the ring, following the tank and fading out over the last 120 frames.
   *
   * Created on demand rather than at level start: most levels never raise a
   * shield, and an invisible sprite following the tank all game is a cost with
   * no payoff.
   */
  private updateShieldSprite(deltaMs: number): void {
    if (!this.shield.on) {
      this.shieldSprite?.destroy();
      this.shieldSprite = null;
      // `:1027` — the next raise re-adds the clip and calls `gotoAndPlay(1)`,
      // so the intro plays again rather than resuming where it stopped.
      this.shieldFrame = 0;
      return;
    }

    if (!this.shieldSprite) {
      // Real `TankShield` art (sprite 212 -> shapes 208-211), at its authored
      // size. It replaced a cyan-tinted `particle-dot` sized `radius * 4`.
      this.shieldSprite = this.add
        .image(this.player.x, this.player.y, `unit-${SHIELD_FRAMES[0]}`)
        .setDisplaySize(TANK_SIZES.shield, TANK_SIZES.shield)
        .setDepth(SHIELD_DEPTH);
      this.shieldFrame = 0;
    }

    // `:1027` then `:1033-1035` — play 1 -> 4 at 30fps and hold on 4.
    this.shieldFrame = Math.min(
      SHIELD_FRAMES.length - 1,
      // `* 30` is the SWF frame rate, spelled the same way as the other
      // per-frame conversions in this file.
      this.shieldFrame + (deltaMs / 1000) * 30,
    );
    const frame = SHIELD_FRAMES[Math.floor(this.shieldFrame)] ?? SHIELD_FRAMES[0];

    this.shieldSprite
      .setTexture(`unit-${frame}`)
      .setDisplaySize(TANK_SIZES.shield, TANK_SIZES.shield)
      .setPosition(this.player.x, this.player.y)
      // `:1015` — `shieldTimer / 120 * 0.9 + 0.1`, which `shieldAlpha` already
      // is. The extra `* 0.45` that used to be here had no AS3 basis: it was
      // damping a solid cyan disc that would otherwise have been opaque. The
      // real art does not need it.
      .setAlpha(shieldAlpha(this.shield));
  }

  private updateSecondary(deltaMs: number): void {
    // `:4262` — the sound fires on the frame the counter *reaches* zero, not
    // on every frame it sits there, so the transition has to be observed
    // across the tick rather than tested after it.
    // `:4259` — the secondary's reload does not run until AimShoot is done, so
    // a player still being told to shoot cannot have a special ready. Reads as
    // a permission rather than a negation; see `tutorial/tutorialGates.ts`.
    const reloadingBefore = this.secondaryFiring.reloadTime > 0;
    if (secondaryReloadRuns(this.profile.tutorial)) {
      tickFiring(this.secondaryFiring, deltaMs);
    }
    if (reloadingBefore && this.secondaryFiring.reloadTime <= 0) {
      getSoundManager(this)?.queue('SpecialReloaded');
    }

    // `:1008-1042` — the window runs down whether or not the trigger is held.
    this.shield = tickShield(this.shield, (deltaMs / 1000) * 30);
    this.updateShieldSprite(deltaMs);
    this.updateGrenades(deltaMs);
    this.updateBalls(deltaMs);
    // After the balls, so a patch laid this frame is aged and applied in the
    // same frame the AS3 would — the spawn block and the expiry block are both
    // inside one update there.
    this.updateHazards(deltaMs);

    // `:3979-3986` — the cooldown gate and the achievement flags sit *above* the
    // weapon dispatch, so a press that passes the gate counts as a weapon use
    // whatever the weapon then decides to do. Only the sound is per-weapon.
    //
    // The port used to gate inside each spawn method and set the flags on
    // success. Identical while every secondary always spawns — which was true
    // until Rockets, which declines when nothing on screen is targetable and
    // still burns `noWeaponsUsed` in the original.
    if (this.secondaryPressed && this.secondaryStats && this.secondary) {
      if (this.secondaryFiring.reloadTime <= 0) {
        this.secondaryFiring.reloadTime += this.secondaryStats.reloadTimeMax;
        this.levelFlags.otherThanTimedBombsFired = true;
        this.levelFlags.noWeaponsUsed = false;

        // The weapon decides only whether it spawns. Returning false refunds
        // the cooldown — `:4169` sets `reloadTimeSecondary = 0`, which is
        // exactly a refund because the gate above guarantees it was zero.
        if (this.useSecondary(this.secondary.kind)) {
          getSoundManager(this)?.queue(this.secondary.sound);
        } else {
          this.secondaryFiring.reloadTime = 0;
        }
      }
    }

    // The blink is a clip loop, not a reaction to anything — `ObjectMine` has no
    // frame control anywhere in the AS3 — so it advances every frame a mine
    // exists, before any detonation check that might remove it.
    for (const mine of this.mines) mine.update(deltaMs);

    if (this.mines.length === 0) return;

    // `:1058` — a mine does not detonate on an invisible or teleporting enemy.
    // The comment here used to say no enemy set those flags; Ghost and
    // ScaredGhost set them now, so the filter is real rather than anticipatory.
    const targets = this.enemies
      .filter((enemy) => enemy.targetable)
      .map((enemy) => ({
        x: enemy.x,
        y: enemy.y,
        radius: enemy.radius,
      }));

    const { mines, detonations } = sweepMines(
      this.mines.map((mine) => mine.spec),
      targets,
    );

    if (detonations.length === 0) return;

    const survivors = new Set(mines);
    this.mines = this.mines.filter((mine) => {
      if (survivors.has(mine.spec)) return true;
      mine.destroy();
      return false;
    });

    // `:6628` — the achievement needs the *mine's* blast to be what killed a
    // Trap, so the parentage is checked here rather than in the shared
    // explosion path, which has no idea what spawned it.
    const trapsBefore = new Set(
      this.enemies.filter((e) => e.enemyType === 'Trap' && e.active),
    );
    for (const spec of detonations) this.spawnExplosion(spec);
    if (trapsBefore.size > 0) {
      for (const trap of trapsBefore) {
        if (!trap.active) this.levelFlags.trapEnemyMineKill = true;
      }
    }
  }

  /**
   * Enemy contact damage.
   *
   * Non-bosses die on contact and pay nothing — a suicide attack, so the only
   * way to earn from an enemy is to kill it first.
   */
  /**
   * Medics topping up everything damaged around them.
   *
   * The loop lives here rather than on the entity because a Medic has to see
   * its peers. `PartGameArea.as:6722` walks the whole enemy array on each
   * pulse and heals *every* damaged enemy in range at once — no nearest-target
   * selection, no randomness — and skips itself via `u != i`.
   *
   * ── Healing a DamageAddict keeps it alive, and that is correct ───────────
   * The heal goes through `setHealth`, whose immunity guard blocks decreases
   * only, so a Medic can top up a `DamageAddict` — and the AS3 agrees, since
   * its immunity lives at the damage sites and the heal writes `hp += 1`
   * unguarded. The arithmetic then produces an unkillable enemy:
   *
   *   heal   1 hp / 15 frames  = 0.0667 /frame
   *   decay  Easy t1  0.04500  -> net +0.0217  never dies
   *          Hard t3  0.07344  -> net -0.0068  dies slowly
   *          boss     0.10000  -> net -0.0333  dies
   *
   * So on most difficulties one Medic out-heals the bleed and the DamageAddict
   * sits at full health, immune to damage and not decaying, until the Medic is
   * killed. Eight of the fifty-five Medic levels also contain DamageAddict, so
   * it is reachable rather than theoretical.
   *
   * This is emergent behaviour from two separately faithful systems, not an
   * oversight in either. Do not "fix" it by special-casing the pair.
   */
  private resolveHealAuras(): void {
    for (const medic of this.enemies) {
      if (!medic.pulsedHeal) continue;
      medic.pulsedHeal = false;

      for (const target of this.enemies) {
        if (target === medic) continue;
        if (target.health >= target.maxHealth) continue;
        if (!isInHealRange(medic, target, medic.healDistance)) continue;

        // Through the funnel, so `healthChanged` fires and an Accelerating
        // enemy healed by a Medic resets its speed ramp — which is the
        // behaviour the two-flag observer was built for.
        target.setHealth(healedTo(target.health, target.maxHealth));
      }
    }
  }

  /**
   * Enemies that reached the bottom of a Defense lane.
   *
   * `PartGameArea.as:5468-5484`: instead of the wall bounce every other mode
   * gets, the enemy damages the player by its contact damage, dies, and pays no
   * money. That last part matters — letting one through is a loss on both
   * counts, health and income.
   *
   * Iterated over a copy because `removeEnemy` mutates `this.enemies`.
   */
  /**
   * `Tank.as:210` — the tank itself reaching the bottom of a Defense lane.
   *
   * Set from the tank's own position, not from an enemy crossing: the Racing
   * achievement is "get there before any enemy does". The flag is set in any
   * mode by the original and filtered to Defense when the achievement reads it,
   * which is reproduced rather than tidied — a mode check here would move the
   * condition and quietly change nothing, until someone read one of the two
   * sites and believed it.
   */
  private trackTankReachedBottom(): void {
    if (this.player.y + this.player.radius >= this.roomHeight) {
      this.levelFlags.hitBottom = true;
    }
  }

  private resolveDefenseBreaches(): void {
    for (const enemy of [...this.enemies]) {
      if (!enemy.breachedLine) continue;
      enemy.breachedLine = false;

      const damage = enemy.stats.damage;
      this.hp = Math.max(0, this.hp - damage);
      this.damageIndicator = damageIndicatorOnHit();
      getSoundManager(this)?.queue('TankEnemyCollision');
      this.cameras.main.shake(90, 0.0012);
      GameEvents.emit('player:damaged', {
        amount: damage,
        health: this.hp,
        maxHealth: TANK_MAX_HP,
      });

      // `:6867` — a line breach is the one death that sounds `BottomCollision`
      // instead of `EnemySquish`.
      this.removeEnemy(enemy, false, true);
    }
  }

  private updateContactDamage(deltaMs: number): void {
    const frames = (deltaMs / 1000) * 30;
    if (this.pushedFrames > 0) this.pushedFrames = Math.max(0, this.pushedFrames - frames);

    for (const enemy of [...this.enemies]) {
      const participants = {
        tankX: this.player.x,
        tankY: this.player.y,
        tankRadius: this.player.radius,
        enemyX: enemy.x,
        enemyY: enemy.y,
        enemyRadius: enemy.radius,
        isBoss: enemy.enemyLevel === 'B',
        // `:5273-5277` — with the shield up a non-boss cannot connect at all,
        // and a boss connects at the doubled radius for zero damage. Both rules
        // already live in tankDamage; nothing ever passed the flag until now.
        shieldOn: this.shield.on,
      };
      // `:5172` — a mid-teleport enemy is intangible, so it neither collides
      // with the tank nor is pushed by anything.
      if (!enemy.simulated) continue;
      if (!isTouchingTank(participants)) continue;

      const result = resolveContact(
        participants,
        {
          enemyDamage: enemy.stats.damage,
          upgrades: this.upgrades,
          pushed: this.pushedFrames > 0,
          shieldOn: this.shield.on,
        },
        this.hp,
      );

      // `:5308` — the shield turns the contact thud into its own sound.
      if (this.shield.on) getSoundManager(this)?.queue('TankShieldCollision');

      if (result.damage > 0) {
        this.hp = result.hp;
        // `:5294` — an enemy reaching the tank. Inside the `damage > 0`
        // branch, so a shielded contact that deals nothing does not flash.
        this.damageIndicator = damageIndicatorOnHit();
        getSoundManager(this)?.queue('TankEnemyCollision');
        this.cameras.main.shake(90, 0.0012);
        GameEvents.emit('player:damaged', {
          amount: result.damage,
          health: this.hp,
          maxHealth: TANK_MAX_HP,
        });
      }

      if (result.push) {
        this.pushedFrames = PUSHED_TIMER_MAX;
        // `:5342` — the push that shoves an enemy off also tears a non-boss
        // grapple loose, restoring its own speed and flinging it away on the
        // 105+-15 / 75+-15 fan. The boss release at `:5323` is the contact
        // path above, which clears the tank's tether instead.
        enemy.releaseGrapple();

        // `:5311-5312` — the knockback itself. It was computed and discarded
        // until T132, so a boss contact moved the player not at all.
        this.player.applyKnockback(result.push.xVel, result.push.yVel);

        // `:5319` — and the un-overlap, **taken from `result.push` rather than
        // recomputed here**.
        //
        // This call site used to derive its own angle and shove on *every*
        // boss contact. With the shield up, `isTouchingTank` reaches to
        // `enemyRadius + tankRadius * 2` (`tankDamage.ts:64`) while the shove
        // placed the tank at `enemyRadius + tankRadius` — so a tank touching
        // the boss with its *shield* was teleported **inward** to the boss's
        // body, every frame, and held there. That is the "sucked in" report.
        //
        // `resolveContact` carries the AS3's `dist < tR + eR - 5` guard, so
        // outside a genuine body overlap it returns the tank's own position and
        // this is a no-op. One rule, one copy.
        this.player.shoveTo(result.push.x, result.push.y);
      }

      if (result.enemyDies) this.removeEnemy(enemy, false);

      if (this.hp <= 0) return;
    }
  }

  /**
   * Spawns the blasts left by enemies that died this frame.
   *
   * Drains rather than iterates: a blast can kill another Exploding enemy,
   * which enqueues its own, so the loop keeps going until the chain settles.
   * The bound is the enemy count — each enemy can only die once, and
   * `removeEnemy` refuses a second removal — so this terminates.
   */
  private flushDeathBlasts(): void {
    let guard = 0;
    while (this.pendingDeathBlasts.length > 0 && guard < 64) {
      guard += 1;
      const blast = this.pendingDeathBlasts.shift()!;
      this.spawnExplosion(blast);
    }
  }

  /**
   * Enemies shooting, and their bullets reaching the tank.
   *
   * Scope is `shootType: Basic` with `shootAngle: Front` — see
   * enemies/enemyFiring.ts for what is deliberately left out.
   */
  private updateEnemyFire(deltaMs: number): void {
    // A destroyed tank neither shoots at nor is shot by anything.
    if (this.outcome.result !== null) return;

    const speedMultiplier = getDifficultyProfile(this.difficulty).enemyBulletSpeed;

    for (const enemy of this.enemies) {
      if (!enemy.shooter) continue;
      enemy.shooter = tickShooter(enemy.shooter, deltaMs);

      // Freeze stops shooting as well as movement — `:6889`.
      if (!canShoot(enemy.shooter, enemy.status.frozen)) continue;
      const volley = createVolley(
        { x: enemy.x, y: enemy.y, rotation: enemy.facingDegrees, radius: enemy.radius },
        enemy.stats.shootType,
        enemy.stats.shootAngle,
        enemy.stats.bulletAmount ?? 1,
        () => this.spawnRng.frac(),
        speedMultiplier,
      );
      // An unported type/pattern yields no bullets; leave the clock alone so
      // it is not silently "firing" blanks on a timer.
      if (volley.length === 0) continue;
      // `:6891` — a grappler may only have one hook out, and none while
      // attached. No other enemy needs this; it is a firing gate, not a
      // property of the bullet.
      if (enemy.grapple && !canFireHook(enemy.grapple)) continue;

      enemy.shooter = registerShot(enemy.shooter);
      if (enemy.grapple) {
        /*
         * **Per hook, not per volley** -- `:7029` sits *inside* the per-bullet
         * loop, so the AS3 counts every round it puts in the air.
         *
         * The two agree for an ordinary grappler, which fires one, and that
         * is why `+ 1` survived: until T264 the **boss** fired nothing at all,
         * so its `bulletAmount` of 3 never reached this line. With the
         * `FrontAmount` pattern ported it does, and the old form counted 1
         * while three hooks were out -- so the first one home would take the
         * counter to zero and let the boss fire again with two still flying,
         * against a gate (`:6891`) that means "none out at all".
         */
        enemy.grapple = {
          ...enemy.grapple,
          bulletsShooting: enemy.grapple.bulletsShooting + volley.length,
        };
      }
      // `:6895-6903` — two names, and a gate. The Trap's shooter has its own
      // sound, and the push is skipped entirely when the shooter is off
      // screen (`distanceAdd = 100`). Both were missing: the port queued one
      // name unconditionally.
      //
      // Gated where the border sound above is not — see `audio/onScreenGate.ts`
      // for why that asymmetry is deliberate.
      const view = this.cameras.main.worldView;
      if (
        isAudibleAt(enemy.x, enemy.y, enemy.radius, {
          cameraX: view.x,
          cameraY: view.y,
          cameraWidth: view.width,
          cameraHeight: view.height,
        })
      ) {
        getSoundManager(this)?.queue(enemy.stats.shootType === 'Trap' ? 'TrapFart' : 'EnemyShoot');
      }

      // `PartGameArea.as:6972-6980` puts traps on `enemyTrapLayer` and
      // everything else on `enemyBulletLayer`, so a trap renders *under* live
      // fire. Purely z-order; in the port that is a depth value.
      const isTrap = enemy.stats.shootType === 'Trap';

      for (const state of volley) {
        // Real `EnemyBullet*` art per `shootType` — it replaced one
        // red-tinted `particle-dot` shared by all six classes. Sized from the
        // SWF's authored dimensions rather than `radius`; the two are separate
        // quantities and the AS3's own values disagree (`Basic` is radius 4
        // against an 11px clip).
        const art = enemyBulletSize(enemy.stats.shootType);
        const texture = enemyBulletTexture(enemy.stats.shootType, state.reflected);
        const sprite = this.add
          .image(state.x, state.y, texture ?? 'particle-dot')
          .setDisplaySize(
            art?.width ?? state.radius * 2.5,
            art?.height ?? state.radius * 2.5,
          )
          // `:6985` and the fan branches set `rotation` from the firing enemy;
          // the clip is rendered with it, as player projectiles are.
          .setRotation(Phaser.Math.DegToRad(state.rotation))
          .setDepth(isTrap ? ENEMY_TRAP_DEPTH : ENEMY_BULLET_DEPTH);
        // Only the fallback needs a tint; the real art carries its own colour.
        if (!texture) sprite.setTint(state.damage > 1 ? 0xff3b6b : 0xff6b6b);
        // Carried per bullet so the homing step needs no lookup back to an
        // enemy that may already be dead.
        this.enemyBullets.push({
          state,
          sprite,
          turnRate: turnRateFor(enemy.stats.shootType),
          // Only hooks need to find their owner again — on impact to attach,
          // on expiry to free the one-hook slot.
          hookOwner: enemy.stats.shootType === 'Hook' ? enemy : null,
          bulletClass: isTrap ? 'EnemyBulletTrap' : 'EnemyBulletBasic',
          shootType: enemy.stats.shootType,
        });
      }
    }

    this.advanceEnemyBullets(deltaMs);
  }

  /** Frees a grappler's one-hook slot, on impact or expiry. */
  private releaseHookSlot(owner: Enemy): void {
    if (!owner.grapple) return;
    owner.grapple = {
      ...owner.grapple,
      bulletsShooting: Math.max(0, owner.grapple.bulletsShooting - 1),
    };
  }

  /**
   * Advances rounds fired at the tank — `handleEnemyBullets` (`:1474`).
   *
   * Runs after a level resolves, but only halfway. `:1492` moves every round
   * unconditionally and ages it; everything after that sits inside
   * `else if(!levelDone)` at `:1520` — the homing, the shield reflect and the
   * hit on the tank. So a resolved level leaves enemy fire flying and fading
   * out harmlessly rather than freezing it mid-air or letting it strike a tank
   * the player can no longer steer.
   */
  private advanceEnemyBullets(deltaMs: number): void {
    if (this.enemyBullets.length === 0) return;

    const levelDone = this.outcome.result !== null;

    const surviving: typeof this.enemyBullets = [];
    const tank = { x: this.player.x, y: this.player.y, radius: this.player.radius };

    for (const entry of this.enemyBullets) {
      // Homing runs before the move, as it does in the AS3 — the round turns,
      // then travels along the new heading in the same frame. Gated: `:1522`
      // is inside the `!levelDone` branch, so a resolved level stops rounds
      // seeking without stopping them travelling.
      if (entry.turnRate !== null && shouldRun('enemyBulletSeeking', levelDone)) {
        entry.state = homeTowardTank(
          entry.state,
          this.player.active ? { x: this.player.x, y: this.player.y } : null,
          entry.turnRate,
          (deltaMs / 1000) * 30,
        );
      }

      const next = advanceEnemyBullet(
        entry.state,
        { roomWidth: this.roomWidth, roomHeight: this.roomHeight },
        deltaMs,
      );
      if (!next) {
        // `:1510` — a missed hook frees the slot when it expires.
        if (entry.hookOwner) this.releaseHookSlot(entry.hookOwner);
        entry.sprite.destroy();
        continue;
      }

      // `:1555` — a reflected round is invisible to the tank for the rest of
      // its short life, which is what stops it coming straight back.
      const reach = isReflectable(entry.bulletClass) ? shieldRadiusMultiplier(this.shield) : 1;
      // `:1520` — no tank collision at all once the level is done. On defeat
      // the AS3 has already removed the tank from the display list (`:2781`),
      // so there is nothing to hit; on a win it is still there and this is
      // what stops a round landing after the player has already won.
      if (
        shouldRun('enemyBulletHitsTank', levelDone) &&
        !next.reflected &&
        hitsTank(next, tank, reach)
      ) {
        // `:1557` — one condition, two entrances. The Trap's mine is exempt
        // from both the doubled reach and the turn-away: it is not a projectile
        // that can be batted aside.
        if (
          isReflectable(entry.bulletClass) &&
          reflectChance(this.shield.on, bulletReflectChance(this.upgrades))
        ) {
          entry.state = reflectBullet(next, tank);
          // `:1600` — `gotoAndStop(2)`, the reflected frame. It replaced a cyan
          // tint on the shared dot. `:1595` also rewrote the bearing, so the
          // rotation below turns the round to face the way it now travels.
          const reflectedTexture = enemyBulletTexture(
            entry.shootType,
            true,
          );
          entry.sprite.setPosition(entry.state.x, entry.state.y);
          if (reflectedTexture) entry.sprite.setTexture(reflectedTexture);
          else entry.sprite.setTint(0x9ad8ff);
          getSoundManager(this)?.queue('ReflectBullet');
          surviving.push(entry);
          continue;
        }

        // `:1567-1571` — the hook damages *and* attaches. `isGrapping` is set
        // on both ranks, but the tank is only tethered by a boss: a non-boss
        // reels itself in and never touches the player.
        if (entry.hookOwner) {
          this.releaseHookSlot(entry.hookOwner);
          if (entry.hookOwner.active) {
            entry.hookOwner.grapple = {
              ...entry.hookOwner.grapple!,
              isGrapping: true,
            };
            if (entry.hookOwner.enemyLevel === 'B') this.player.tetheredTo = entry.hookOwner;
          }
        }

        // `:1579` — an enemy bullet landing.
      this.hp = applyBulletToTank(this.hp, next.damage);
      this.damageIndicator = damageIndicatorOnHit();
        getSoundManager(this)?.queue('TankDamaged');
        this.cameras.main.shake(60, 0.0008);
        GameEvents.emit('player:damaged', {
          amount: next.damage,
          health: this.hp,
          maxHealth: TANK_MAX_HP,
        });
        entry.sprite.destroy();
        continue;
      }

      entry.state = next;
      entry.sprite
        .setPosition(next.x, next.y)
        // Kept live so a homing round (`:1522`) and a reflected one (`:1595`)
        // both face where they are actually going, not where they were fired.
        .setRotation(Phaser.Math.DegToRad(next.rotation))
        .setAlpha(bulletAlpha(next));
      surviving.push(entry);
    }

    this.enemyBullets = surviving;
  }

  /**
   * Flag levels — `PartGameArea.handleFlag`.
   *
   * Keeps exactly one flag on the field while any remain, arms it, and credits
   * the reward when the tank reaches it. See waves/flag.ts, including why the
   * money is awarded directly rather than scattered as pickups.
   */
  private updateFlag(deltaMs: number): void {
    const wave = this.wave;
    const spec = this.levelSpec;
    if (!wave || !spec || spec.mode !== 'Flag') return;
    // Nothing more to place once the last flag is taken.
    if (wave.flagsLeft <= 0) {
      this.clearFlagMarker();
      return;
    }

    if (!this.flag) {
      const placed = placeFlag({
        tankX: this.player.x,
        tankY: this.player.y,
        roomWidth: this.roomWidth,
        roomHeight: this.roomHeight,
        flagRadius: FLAG_RADIUS,
        random: () => this.spawnRng.frac(),
      });
      // Null means no legal position this frame; try again next one rather
      // than crashing the way the AS3's unguarded array index would.
      if (!placed) return;

      this.flag = placed;
      // `ItemFlag` — sprite 1360 places shape 1359 (`frameCount: 1`, so no
      // waving animation exists to port). Drawn at its **authored** 33x33, not
      // at `FLAG_RADIUS * 2`: the radius is the pickup range and the two are
      // separate quantities, which is the rule T85 established when the
      // projectile art stopped being sized from `bulletRadius`.
      //
      // No tint — the art carries its own colour. It replaced a cyan-tinted
      // `particle-dot`.
      this.flagMarker = this.add
        .image(placed.x, placed.y, `unit-${FLAG_SHAPE}`)
        .setDisplaySize(FLAG_ART_SIZE, FLAG_ART_SIZE)
        .setDepth(9);
    }

    this.flag = tickFlag(this.flag, deltaMs);
    // Dimmed while arming, so "cannot take this yet" is visible.
    this.flagMarker?.setAlpha(this.flag.timer > 0 ? 0.45 : 1);

    if (!canCaptureFlag(this.flag, { x: this.player.x, y: this.player.y, radius: this.player.radius })) {
      return;
    }

    getSoundManager(this)?.queue('FlagPickup');
    registerFlagCaptured(wave);

    // Divergence: credited straight to the balance rather than scattered as
    // ItemMoney pickups. See waves/flag.ts.
    //
    // Through `campaignMoney` like every other payout (`D-3`): a Flag level's
    // whole income is its flags, so leaving this unscaled would have made Flag
    // the one mode paying half what the rest do.
    const reward = campaignMoney(spec.flagMoney);
    this.currency += reward;
    GameEvents.emit('currency:earned', { amount: reward, total: this.currency });

    this.flag = null;
    this.clearFlagMarker();
    this.emitWaveState();
  }

  private clearFlagMarker(): void {
    this.flagMarker?.destroy();
    this.flagMarker = null;
  }

  /**
   * Decides and advances the end of the level.
   *
   * The AS3 does not hand over the instant the last enemy dies: it waits until
   * every dropped coin is collected (or the player is dead), then counts down
   * 15 frames. See waves/levelOutcome.ts.
   */
  private updateOutcome(deltaMs: number): void {
    const before = this.outcome.result;

    this.outcome = tickOutcome(
      this.outcome,
      {
        // The live count goes *into* isWaveComplete, which applies it only to
        // the arena-clearing modes. Applying it here vetoed Flag and Boss,
        // whose arenas never empty.
        waveComplete: this.wave !== null && isWaveComplete(this.wave, this.enemies.length),
        tankHp: this.hp,
        // The AS3 counts `ItemMoney` — coins *dropped by killed enemies* —
        // and holds the level open until they are picked up. This port has no
        // drops: `removeEnemy` pays out directly on death. So there is never
        // anything to wait for.
        //
        // This once read a count of eight decorative placeholder coins laid at
        // level start — scaffolding, not drops, which a player had no reason to
        // collect, so the handover was gated forever and no level could finish.
        // That board has since been deleted outright; this zero survives it,
        // because the reason for the zero is that `ItemMoney` is unported.
        // Restore the real count when drops become collectable objects.
        // A real reader at last. `:662` counts the loose `ItemMoney`, and the
        // handover waits on it — so a level that has resolved holds the results
        // screen while coins are still being hoovered up.
        moneyOnFloor: this.coins.length,
      },
      deltaMs,
    );

    // The frame the outcome is first decided: music, and the tank's send-off.
    if (before === null && this.outcome.result !== null) {
      getSoundManager(this)?.setMusic(outcomeMusic(this.outcome.result));

      if (this.outcome.result === 'lost') {
        // Radius 150, damage 0 — spectacle only, it cannot hurt anything.
        this.spawnExplosion({
          x: this.player.x,
          y: this.player.y,
          radius: TANK_DEATH_BLAST_RADIUS,
          damage: 0,
          type: 'Normal',
          smallSound: false,
        });
        this.player.setVisible(false);
      }

      console.info(`[GameplayScene] Level ${this.level}: ${this.outcome.result}.`);
    }

    if (this.outcome.finished && !this.banked) {
      // Latched whether or not anything is written, so a sandbox run cannot
      // re-enter this block every frame looking for work it will never do.
      this.banked = true;

      // The AS3 saves at defined moments rather than continuously; level end is
      // one of them. The sandbox rule and all three writes live in
      // `bankLevelOutcome` so they can be tested against a real profile — the
      // scene cannot be instantiated, and a regex over this file cannot tell
      // whether the guard is actually reached.
      /*
       * ── Divergence: no clean-run gate on the weapon flags ────────
       *
       * `:2764-2770` clears the four "did it cleanly" flags when
       * `ScreenGame.hp < 95`, so FlagNoWeapons, DefensiveBombs and
       * BossOnlySpecial each *also* demanded a near-flawless run. That is what
       * their descriptions mean by "and get 3 medals".
       *
       * Removed by request, and the measurement is why it is not merely
       * strict: driven on level 1-1, standing still and firing, the tank goes
       * from 100 hp to **94 in four seconds**. Contact damage is continuous,
       * so holding a whole Defense level inside a five-point budget is close
       * to impossible — the achievement was reachable in principle and not in
       * practice. Two separate reports of "KABOOM never unlocks" came from
       * exactly this.
       *
       * The three are now about the thing their titles are about: which
       * weapons were used. `achievementWording.ts` corrects the descriptions
       * to match, since the generated strings still describe the old rule.
       *
       * `Idle` is unaffected either way — `nothingPressed` was never in this
       * list, which is what let a *lost* level earn it before T213.
       */

      this.banking = bankLevelOutcome(this.profile, {
        sandbox: this.sandbox,
        // `ScreenStatus.as:512` gates the level guide's re-point on this.
        autoSelect: readGameplayOptions(getOptionsStore(this)).autoSelect,
        upgrades: this.upgrades,
        currency: this.currency,
        world: this.world,
        level: this.level,
        difficulty: this.difficulty,
        // The medal count comes from remaining HP, and a loss ends at 0 — so
        // the win/lose result is derived there rather than passed alongside.
        hp: this.hp,
        // No `completed` here: `bankLevelOutcome` derives it from whether the
        // level was actually won. Passing `true` for any finish is what let a
        // *lost* level earn "Idle" — see the note at its call site.
        levelRecord: {
          mode: this.levelSpec?.mode ?? 'Normal',
          flags: this.levelFlags,
        },
        kills: this.kills,
        // The level's takings, not the running balance — see the field's note.
        earned: this.currency - this.openingBalance,
      });
    }

    if (this.outcome.finished) {
      GameEvents.emit('level:ended', {
        result: this.outcome.result!,
        world: this.world,
        level: this.level,
        kills: this.kills,
        currency: this.currency,
        // A win has just recorded a value, which is what unlocks the next
        // level; a loss records nothing, so there is nothing to move on to.
        // `nextLevelAfter` rolls over into the next world, which the inline
        // check this replaced did not — see levelProgress.ts.
        nextLevel:
          this.outcome.result === 'won' ? nextLevelAfter(this.world, this.level) : null,
        // The reveal pages. Empty on a sandbox run and on a loss, which is what
        // `bankLevelOutcome` returns in both cases.
        medals: this.banking?.medals ?? 0,
        // The medal's *shape* comes from the mode — `ScreenLevelSelect.as:874`.
        mode: this.levelSpec?.mode ?? 'Normal',
        newAchievements: this.banking?.newAchievements ?? [],
        newEnemies: this.banking?.newEnemies ?? [],
      });
      // Stop simulating; the result overlay owns the screen from here.
      //
      // **This is the right place, and it was checked rather than assumed.**
      // It fires at `outcome.finished`, not at `outcome.result` — the AS3's two
      // stages, and this is the later one. `levelDoneFunction` (`:667`) waits
      // for the loose money and a 15-frame timer, then sets
      // `Main.changeScreen = "Status"` and leaves the gameplay screen
      // altogether. The original never draws its results screen over a live
      // scene, so pausing here is the closest analogue available.
      //
      // The window this port used to get wrong is the one *before* this, where
      // it ran everything and the AS3 runs about half. `waves/levelDoneGate.ts`
      // now holds that partition.
      this.scene.pause();
    }
  }

  /**
   * Shift/Q — toggles between the two equipped slots. `ScreenGame.update`
   * (`:481-513`).
   *
   * ── A toggle with a refusal, not a ring ───────────────────────────────
   * The AS3 swaps 1 <-> 2 **only when the target slot holds a weapon**. With
   * one slot filled the press does nothing whatever: no sound, no reload
   * change, no weapon change. That refusal is what makes the equip screen
   * load-bearing — the player picks two weapons and toggles those, rather than
   * cycling everything they own.
   *
   * This previously walked every ported primary and wrote the winner into slot
   * 1, because there was no equip screen to fill slot 2. That made the slots
   * decorative and is gone.
   *
   * ── The reload cost of a switch ───────────────────────────────────────
   * A successful switch pays the **incoming** weapon's full reload. The AS3
   * writes `reloadTime` twice — once before `chooseWeapon` with the outgoing
   * weapon's `reloadTimeMax` (`:490`/`:495`) and once after with the incoming
   * one's (`:506`/`:511`) — and the second overwrites the first, so only the
   * incoming value survives. The first write is dead code.
   *
   * Two earlier readings of this were both wrong. `createFiringState()` reset
   * it to 0, i.e. ready to fire now, which granted a free shot and made Q-mash
   * an unbounded rate. Carrying the old countdown over was closer but still not
   * the rule. A refused switch changes nothing at all, including this.
   */
  private cycleWeapon(): void {
    const loadout = this.profile.loadout;

    const target = nextSlot(loadout, this.currentSlot);
    // The other slot is empty. Nothing happens — deliberately not even a sound.
    if (target === null) return;

    const name = loadout.equippedWeapons[target - 1];
    const next = getWeapon(name);
    // Equipped but unported, or unowned. `resolveWeaponStats` returns null at
    // upgrade level 0, which is the ownership test the shop uses too.
    const stats = next ? resolveWeaponStats(next, this.upgrades) : null;
    if (!next || !stats) {
      console.warn(`[GameplayScene] Slot ${target} holds "${name}", which cannot be fired.`);
      return;
    }

    this.currentSlot = target;
    this.weapon = next;
    this.weaponStats = stats;

    // `ScreenGame.as:513` calls `setVisibleTankWeapon()` on every switch, so
    // the turret art changes with the weapon rather than only at level start.
    this.player.setWeaponArt(next.name);

    // `chooseWeapon` writes `primaryWeapon` so a mid-level quit and resume
    // returns to the same slot. The slot *contents* are not touched: switching
    // is not equipping.
    this.profile.setLoadout(chooseWeapon(loadout, target));

    // The incoming weapon's full reload. See the note above.
    this.firing.reloadTime = stats.reloadTimeMax;

    getSoundManager(this)?.queue('WeaponChange');
    // The switch pays a full reload (`:506`/`:511`), so the bar drops to empty
    // here. It used to need a non-zero `capacity` to keep the readout mounted;
    // `ReloadReadout` has no such guard, because an empty bar is an ordinary
    // state rather than a reason to hide the weapon name.
    this.emitReloadBars();
    console.info(`[GameplayScene] Weapon: ${next.name} (slot ${target})`);
  }

  /**
   * Spawns a blast at the bullet's position and applies it once.
   *
   * The AS3 queues explosions and resolves them on the next frame; resolving
   * immediately is equivalent because `canDamage` is true for exactly one frame
   * either way, and it avoids a frame of latency between impact and damage.
   */
  private queueExplosion(bullet: Bullet): void {
    this.spawnExplosion({
      x: bullet.x,
      y: bullet.y,
      radius: bullet.explosionRadius,
      damage: bullet.damage,
      type: 'Normal',
      // Bullet impacts use the small sound; grenades and mines use the big one.
      smallSound: true,
    });
  }

  /** `spawnExplosion` — the one path every blast in the scene goes through. */
  private spawnExplosion(spec: ExplosionSpec): void {
    const explosion = createExplosion(spec);

    getSoundManager(this)?.queue(explosionSound(explosion.smallSound));
    new Explosion(this, explosion);

    // `:4377` — every blast throws generic debris, with both the count and the
    // reach scaled off its radius. `BulletDestroy` rather than an enemy colour:
    // this is the explosion coming apart, not anything it hit.
    this.burst({
      type: 'BulletDestroy',
      count: Math.round(explosion.radius / 10),
      x: explosion.x,
      y: explosion.y,
      distance: explosion.radius,
    });

    const targets = this.enemies.map((enemy) => ({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
    }));

    // Snapshot the caught enemies first: removing one mid-loop would shift the
    // indices findEnemiesInBlast returned.
    // `:6437` — an invisible or teleporting enemy is untouched by blasts.
    const caught = findEnemiesInBlast(explosion, targets)
      .map((i) => this.enemies[i])
      .filter((enemy) => enemy.targetable);

    for (const enemy of caught) {
      // The gate and the stamp live in `planBlastOn` so they can be driven with
      // real state — see `sceneHarness.test.ts`. This loop applies the answer.
      const plan = planBlastOn(
        explosion,
        {
          targetable: true,
          trailId: enemy.status.trailId,
          multipliers: enemy.damageMultipliers,
        },
        { iceTrailId: this.iceTrailId, equippedSecondary: this.secondary?.name },
      );

      // `:6484` — the refusal covers the damage as well as the status, because
      // the `hp -=` sits inside that branch.
      if (!plan.applies) continue;

      // `:6607` — the status lands *before* the damage, so an enemy killed by
      // the blast still spent a frame frozen or poisoned in the AS3's ordering,
      // and a survivor carries the effect either way.
      if (plan.stampGeneration) enemy.status.trailId = this.iceTrailId;
      this.applyBlastStatus(explosion, enemy);

      this.damageEnemy(enemy, plan.damage);

      if (enemy.health <= 0) {
        this.removeEnemy(enemy, true);
      } else {
        enemy.flashDamage(impactFeedback(enemy.damageMultipliers, 'Explosions'));
      }
    }
  }

  /**
   * Freeze or poison from a blast, where the explosion carries a payload.
   *
   * Routed through the same `statusEffects` timers a bullet uses, so the
   * stacking rules come for free: poison compares strength and keeps the
   * stronger, freeze overwrites. A `Normal` blast carries no payload and does
   * nothing here, which is every explosion the port had before the Ice and
   * Poison grenades.
   */
  private applyBlastStatus(explosion: ExplosionSpec, enemy: Enemy): void {
    if (explosion.effectTime === undefined || explosion.effectTime <= 0) return;

    if (explosion.type === 'Ice') {
      // The `:6554` stamp moved to `planBlastOn`, which decides it alongside
      // the gate it is coupled to. This applies only the freeze.
      // `:5868` — only on a fresh freeze. See `Enemy.freeze`.
      if (enemy.freeze(explosion.effectTime, this.levelSpec?.mode === 'Tower')) {
        getSoundManager(this)?.queue('Freeze');
      }
      // `:6324` — freezing a raged Temperamental. Unreachable until the Ice
      // Grenade landed, because nothing dealt Ice damage: the achievement was
      // documented as a known gap and this is the source that closes it.
      if (enemy.enemyType === 'Temperamental') this.levelFlags.temperamentalFrozen = true;
      return;
    }

    if (explosion.type === 'Poison') {
      applyPoison(
        enemy.status,
        { poisonTime: explosion.effectTime, poisonDamage: explosion.effectDamage ?? 0 },
        enemy.damageMultipliers.Poison,
      );
    }
  }

  /**
   * A flame touching an enemy.
   *
   * Fire and freeze are exclusive: `:6002` requires `frozen == false` before
   * any fire damage lands, and `:5922` instead knocks 15 frames off the freeze
   * timer. Fire thaws a frozen enemy rather than burning it.
   */
  private burnEnemy(enemy: Enemy, bullet: Bullet): void {
    if (enemy.status.frozen) {
      enemy.status.frozenTimer = Math.max(0, enemy.status.frozenTimer - FIRE_THAW_FRAMES);
      if (enemy.status.frozenTimer === 0) enemy.status.frozen = false;
      return;
    }

    // `:6006` — the burning loop, re-asserted for as long as a flame is on
    // something that burns. Two of `:6002`'s three gates are already spent by
    // the time we get here: `frozen == false` is the early return above, and
    // `theBullet == "[object BulletFire]"` is why `burnEnemy` was called at
    // all. The rest — the multiplier and `:6004`'s `DamageAddict` exclusion —
    // is `flameBurnSounds`, which is a module rather than an inline expression
    // so the exclusion can be driven against real enemy data instead of
    // grepped for. See `audio/burningLoop.ts`.
    if (flameBurnSounds(enemy.enemyType, enemy.damageMultipliers.FireLava)) {
      getSoundManager(this)?.keepLoopAlive('Burning');
    }

    this.hitEnemy(enemy, bullet);
  }

  /**
   * The burst a round makes on an enemy — `:5654-5828`, via `impactCue.ts`.
   *
   * Shared by the two places a round lands: the ordinary damage path, and the
   * timed bomb, which deals no damage at all and so never reaches `hitEnemy`.
   * Before T220 that second call site did not exist, and the bomb stuck to an
   * enemy with no visible impact — `:5828` throws three pieces as it attaches.
   */
  private spawnImpactBurst(enemy: Enemy, bullet: Bullet): void {
    const burst = impactBurst({
      impactClass: impactClassOf(bullet.as3Class),
      bulletClass: bullet.as3Class,
      // `:5654` places the burst on the enemy's rim, not at the round. The
      // rim is derived inside `impactBurst` from these three, so the two call
      // sites cannot disagree about where an impact is.
      enemyX: enemy.x,
      enemyY: enemy.y,
      enemyRadius: enemy.radius,
      // The AS3's `angleToBullet` points from the enemy to the round, and the
      // debris is thrown back along it — away from the impact, not through it.
      angleToBullet: Phaser.Math.RadToDeg(
        Phaser.Math.Angle.Between(enemy.x, enemy.y, bullet.x, bullet.y),
      ),
      enemyParticle: enemy.particle,
      multipliers: enemy.damageMultipliers,
      damageType: bullet.damageType,
      isBoss: enemy.enemyLevel === 'B',
      strongWeakTimer: enemy.strongWeakTimer,
    });

    if (import.meta.env.DEV) {
      // See `lastImpact` above. Recorded before the spawns are consumed,
      // and *outside* the `spawns.length > 0` case on purpose — an empty
      // burst is the answer for fire and penetrating rounds, and a probe that
      // only recorded non-empty ones could not tell that from never being
      // called at all.
      const first = burst.spawns[0];
      this.lastImpact = {
        bulletClass: bullet.as3Class,
        spawns: burst.spawns.length,
        offset:
          first === undefined
            ? -1
            : Math.round(Phaser.Math.Distance.Between(enemy.x, enemy.y, first.x, first.y)),
        radius: Math.round(enemy.radius),
      };
    }

    for (const spawn of burst.spawns) this.burst(spawn);
    // `:5656-5965` — the impact sound rides on the same immunity check the
    // cue does, so an immune hit is silent as well as debris-less.
    if (burst.sound) getSoundManager(this)?.queue(burst.sound);
    if (burst.armCooldown) enemy.strongWeakTimer = STRONG_WEAK_TIMER_MAX;
  }

  /** @returns whether the hit killed the enemy — the Cake burst needs it. */
  private hitEnemy(enemy: Enemy, bullet: Bullet): boolean {
    // Poison lands before the direct hit is resolved, matching the AS3 order
    // (`:5927` sits inside the damage block, ahead of the kill check at
    // `:5981`). It is scaled by the enemy's own Poison resistance, and an
    // immune enemy takes none — applyPoison refuses outright.
    // `:5837-5857` — the Icicle freezes on impact, scaled by the enemy's own
    // Ice resistance and quartered against a boss. Same timer the Ice Grenade's
    // blast writes to, so the two stack by the same rule.
    if (bullet.appliesFreeze && enemy.damageMultipliers.Ice > 0) {
      // `:5868` — only on a fresh freeze. See `Enemy.freeze`.
      if (enemy.freeze(bullet.freezeTime, this.levelSpec?.mode === 'Tower')) {
        getSoundManager(this)?.queue('Freeze');
      }
      if (enemy.enemyType === 'Temperamental') this.levelFlags.temperamentalFrozen = true;
    }

    if (bullet.appliesPoison) {
      const poisoned = applyPoison(
        enemy.status,
        { poisonTime: bullet.poisonTime, poisonDamage: bullet.poisonDamage },
        enemy.damageMultipliers.Poison,
      );
      // `:6364` — the flag is set where the poison lands, so an immune enemy
      // that `applyPoison` refuses does not count.
      if (poisoned && enemy.enemyType === 'Medic') this.levelFlags.doctorPoisoned = true;
    }

    // The Cannon's plain `Bullet` is untyped, so this is a no-op multiplier
    // today — it becomes load-bearing as the typed weapons are ported.
    const result = applyBulletDamage(
      enemy.health,
      bullet.damage,
      enemy.damageMultipliers,
      bullet.damageType,
    );
    // `:5981` asks whether the **full** hit would kill, before any boss factor
    // exists, and a yes kills. So the factor only ever cuts a hit the boss
    // survives. A `DamageAddict` is named among the survivors, so its heal is
    // always cut.
    const survives = !result.killed || isImmuneToDamage(enemy.enemyType);
    const factor = survives
      ? bossDamageFactor(bullet.as3Class, enemy.enemyLevel === 'B')
      : 1;
    this.damageEnemy(enemy, result.damageDealt * factor);

    // `:5685-5820` — debris in the enemy's colour, plus a Strength, Weakness
    // or Immune cue. The rule lives in `effects/impactCue.ts`; forty of the
    // AS3's sixty-four spawn sites are copies of it, one per bullet class.
    this.spawnImpactBurst(enemy, bullet);

    // The enemy's own health, not the arithmetic's: a `DamageAddict` is healed
    // by a hit that would have killed anything else.
    if (enemy.health > 0) {
      enemy.flashDamage(impactFeedback(enemy.damageMultipliers, bullet.damageType));
      return false;
    }

    this.removeEnemy(enemy, true);
    return true;
  }

  /**
   * Deals `amount` to an enemy, and shows the heal if that is what it did.
   *
   * Every damage site in the scene goes through here, so a `DamageAddict` heals
   * visibly from all of them — `hitDamageAddict` (`:4269`) is called from each.
   *
   * `continuous` marks damage that lands every frame. The AS3 shows poison's
   * heal on every tenth (`:6420`) and lava's on every one; this uses the tenth
   * for both, so an enemy standing in lava is not buried in crosses.
   *
   * No sound: the AS3 queues `EnemyHeal`, and its own `SoundManager` has no
   * sound by that name.
   */
  private damageEnemy(enemy: Enemy, amount: number, continuous = false): void {
    const before = enemy.health;
    enemy.takeDamage(amount);
    if (enemy.health <= before) return;

    if (continuous) {
      if (this.time.now < enemy.nextHealCueAt) return;
      enemy.nextHealCueAt = this.time.now + HEAL_CUE_INTERVAL_MS;
    }

    // `:4313-4322` — somewhere on the body, drifting up.
    const angle = Math.random() * 2 * Math.PI;
    const distance = Math.random() * enemy.radius * 0.75;
    this.burst({
      type: enemy.enemyLevel === 'B' ? 'HealBoss' : 'Heal',
      count: 1,
      x: enemy.x + Math.cos(angle) * distance,
      y: enemy.y + Math.sin(angle) * distance,
      distance: 0,
      startAngle: 270,
      randAngle: 0,
    });
  }

  /**
   * Removes an enemy from play.
   *
   * `payMoney` is false when the enemy reached the tank: the AS3 sets
   * `noMoney = true` on contact, so a suicide attack earns the player nothing.
   */
  /**
   * @param bottomCollision the enemy died by crossing the Defense line, which
   * selects `BottomCollision` over `EnemySquish` (`:6861-6868`). Defaults false
   * so every other caller keeps the ordinary death sound.
   */
  private removeEnemy(enemy: Enemy, payMoney: boolean, bottomCollision = false): void {
    // `:6837` — the body bursts into debris of its own colour. Count and reach
    // both scale with the enemy's radius, so a boss showers and a small enemy
    // puffs; the remaining arguments are `spawnParticle`'s defaults, which put
    // it in a full circle at rest. The divisor is the AS3's, unscaled — T219
    // raised it and T220 put it back.
    this.burst({
      type: enemy.particle,
      count: Math.round(enemy.radius / 1.5),
      x: enemy.x,
      y: enemy.y,
      distance: enemy.radius,
    });

    // `Tank.as:94-99` — the tether is held by reference, and the AS3 notices it
    // has gone by testing `stage.contains`. Clearing it here is the same thing
    // said at the moment it becomes true, and it restores the player's own
    // upgraded handling.
    if (this.player.tetheredTo === enemy) this.player.tetheredTo = null;

    // Everything below is once-per-enemy, so the guard is the first thing in
    // the function.
    //
    // It used to sit lower, immediately above `registerEnemyKilled` — the line
    // it was added to protect. That left the payout and the kill tally outside
    // it, so a double call no-oped the wave counter while paying twice and
    // counting the kill twice. The counter looked right and the summary read
    // exactly 2x the real total.
    const index = this.enemies.indexOf(enemy);
    if (index === -1) {
      if (import.meta.env.DEV) {
        console.warn(
          `[GameplayScene] removeEnemy called twice for ${enemy.enemyType}. ` +
            'Harmless now, but a caller is resolving the same death twice.',
        );
      }
      return;
    }

    if (payMoney) {
      // A kill counts exactly where the removal counts. Contact deaths pass
      // false — a suicide attack pays nothing and is not a kill.
      this.kills += 1;
    }

    // `:6861-6868` — **every** death sounds, and the two names are an
    // either/or: `if(!bottomCollision) EnemySquish else BottomCollision`.
    //
    // Two corrections in one line. The push sits *below* the `noMoney` gate at
    // `:6842` and the KillReload block at `:6850`, so it is **not** conditional
    // on the death paying out — the port had it inside `payMoney`, which meant
    // a contact suicide died silently. And `BottomCollision` was unreachable
    // because it is the branch for exactly the deaths that pay nothing.
    getSoundManager(this)?.queue(bottomCollision ? 'BottomCollision' : 'EnemySquish');

    // `:6842` — the drop. Scattered as coins the player must collect, not
    // credited outright: this used to add `enemy.stats.money` straight to the
    // balance, which skipped the pickup entirely *and* made the level-done
    // wait vacuous, since there was never anything on the floor to wait for.
    //
    // `dropAmount` carries the two AS3 branches — Flag levels pay nothing on a
    // kill, and in Boss levels only the boss pays full — plus the `hp == 0`
    // zeroing from inside `spawnMoney` (`:368`).
    this.dropCoins(
      dropAmount({
        money: enemy.stats.money,
        isBoss: enemy.enemyLevel === 'B',
        // The live quota, not a constant: `bossCountFor` derives it from the
        // spec and it is 0 outside Boss mode, where `dropAmount` ignores it.
        bossAmount: this.wave?.bossAmount ?? 1,
        mode: this.levelSpec?.mode ?? 'Normal',
        reachedTank: !payMoney,
        tankHp: this.hp,
      }),
      enemy.x,
      enemy.y,
      enemy.radius,
    );

    // `:6849` — Kill Reload, and note where it sits: **outside** the `noMoney`
    // gate the payout above is inside (`:6842`). So a contact suicide, which
    // pays nothing and is not counted as a kill, still shortens the secondary
    // cooldown. Same placement here, for the same reason.
    //
    // It also fires for a lava-trail kill, because the hazard sweep resolves
    // deaths through this method and `:6282` sets the same `dead` flag a bullet
    // does. That is the case this rule is easiest to get wrong on.
    this.secondaryFiring.reloadTime = applyKillReload(
      this.secondaryFiring.reloadTime,
      killReloadBonus(this.upgrades),
    );

    // Queued, not spawned — see pendingDeathBlasts. Fires on any death,
    // including a contact suicide, which is what `:5301` does by setting
    // `dead = true` on that path too.
    const blast = deathExplosion(enemy);
    if (blast) this.pendingDeathBlasts.push(blast);

    if (this.wave) registerEnemyKilled(this.wave, enemy.enemyLevel === 'B');

    this.enemies.splice(index, 1);
    enemy.destroy();

    this.emitWaveState();
  }

  /**
   * Publishes wave state to the HUD.
   *
   * Single path on purpose: this was emitted from three places with three
   * different values, and the one in `collect()` sent the *pickup* count, so
   * grabbing a coin turned the enemy counter into a coin counter.
   *
   * Flag and Boss levels spawn indefinitely, so `enemiesLeft` is not a
   * countdown for them — it never decrements. For those the honest figure is
   * how many are on screen; the meaningful progress counter is flags or
   * bosses.
   */
  private emitWaveState(): void {
    const spec = this.levelSpec;
    const wave = this.wave;
    /*
     * Only Flag levels are open-ended for this purpose. Boss levels used to be
     * lumped in here and reported `this.enemies.length` — the live on-screen
     * population — which is not progress and was removed from the HUD in T197.
     * A Boss level does have a finite complement: `waveState` seeds
     * `enemiesLeft` from `spec.totalEnemies` for it exactly as for an arena
     * level (`waveState.ts:140`), and `isWaveComplete` reads it down to zero.
     */
    const indefinite = spec?.mode === 'Flag';

    // An enemy of an arena wave is in exactly one of three places, and the
    // three move between each other without changing the total:
    //
    //   enemiesLeft      not yet announced   (registerSpawn takes one)
    //   pendingWarnings  announced, marker on screen, not yet spawned
    //   this.enemies     alive in the arena
    //
    // `pendingWarnings` was missing, so the count dipped by one for the whole
    // time a warning marker was counting down — which is most of the time at a
    // 45-frame spawn interval.
    const remaining = indefinite
      ? this.enemies.length
      : (wave?.enemiesLeft ?? 0) + (wave?.pendingWarnings ?? 0) + this.enemies.length;

    /*
     * Killed is derived by subtraction rather than counted, so it cannot drift
     * from the three-places accounting above: an enemy is announced, pending
     * or alive, and anything no longer in one of the three is dead. A separate
     * kill counter would be a fourth number to keep in step, which is the
     * shape `removeEnemy`'s idempotence bug already took once.
     */
    const total = spec?.totalEnemies ?? 0;
    const killed = Math.max(0, total - remaining);
    const flagsTotal = spec?.flagCount ?? 0;
    const flagsCaptured = Math.max(0, flagsTotal - (wave?.flagsLeft ?? 0));

    // Emitting only on change: this is called every frame so the figure cannot
    // go stale, and a level is ~10 changes rather than ~10,000 events.
    const signature = `${this.level}|${killed}/${total}|${spec?.mode ?? 'Normal'}|${flagsCaptured}/${flagsTotal}`;
    if (signature === this.lastWaveSignature) return;
    this.lastWaveSignature = signature;

    GameEvents.emit('wave:changed', {
      wave: this.level,
      enemiesKilled: killed,
      enemiesTotal: total,
      mode: spec?.mode ?? 'Normal',
      flagsCaptured,
      flagsTotal,
    });
  }

  /** Live counts by type, for the Flag/Boss balancing branch of the draw. */
  private livePopulation(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const enemy of this.enemies) {
      counts[enemy.enemyType] = (counts[enemy.enemyType] ?? 0) + 1;
    }
    for (const warning of this.warnings) {
      counts[warning.type] = (counts[warning.type] ?? 0) + 1;
    }
    return counts;
  }

  private updateHud(delta: number): void {
    // The Mine's cooldown is a flat 600 frames — 20 seconds — so it needs a
    // readout, unlike the primaries where the reload is barely perceptible.
    const cooldown = this.secondaryFiring.reloadTime;
    const secondary =
      this.secondary === undefined
        ? '—'
        : cooldown > 0
          ? `${this.secondary.name} ${Math.ceil(cooldown / 30)}s`
          : `${this.secondary.name} [SPACE]`;

    this.hudText.setText(
      [
        `${this.weapon?.name ?? '—'} [Q]`,
        secondary,
        `COINS ${this.currency}`,
        `KILLS ${this.kills}`,
        `LEFT ${(this.wave?.enemiesLeft ?? 0) + this.enemies.length}`,
      ].join('    '),
    );

    void delta;
  }


  /**
   * Edge-of-screen markers — `PartInterface.handleEnemyMarkers` (`:477`) and
   * `markTheFlag` (`:318`), called from the same per-frame block as the
   * minimap.
   *
   * **The AS3's marker pool is a growing array of clips reused across frames**
   * (`:495-515`); this hides spares instead of destroying them, which is the
   * same lifetime with less churn. Every rule about *where* a marker goes lives
   * in `offScreenMarkers.ts`, so this is placement and nothing else.
   */
  private drawOffScreenMarkers(): void {
    const view = this.cameras.main.worldView;
    const room = { width: this.roomWidth, height: this.roomHeight };
    const mode = this.levelSpec?.mode ?? 'Normal';

    /* ── enemies ─────────────────────────────────────────────────────────── */
    // `:1073` — no markers at all when the room fits inside the view, because
    // nothing can be off screen. Live view, not the AS3's frozen 640x400.
    const wanted: { x: number; y: number; rotation: number; danger: boolean; scale: number }[] = [];
    if (markersApply(room, view)) {
      for (const enemy of this.enemies) {
        const where = outsideWindow(
          { x: enemy.x, y: enemy.y, halfWidth: enemy.radius, halfHeight: enemy.radius },
          view,
          enemy.teleporting,
        );
        if (!where.outside) continue;
        wanted.push(
          enemyMarker(where, { x: enemy.x - view.x, y: enemy.y - view.y }, view, {
            boss: enemy.enemyLevel === 'B',
            defense: mode === 'Defense',
            damageAddict: enemy.enemyType === 'DamageAddict',
          }),
        );
      }
    }

    while (this.enemyMarkers.length < wanted.length) {
      this.enemyMarkers.push(
        this.add.image(0, 0, `unit-${MARKER_CLIPS.MarkerEnemy.shapes[0]}`).setDepth(100),
      );
    }

    for (const [index, sprite] of this.enemyMarkers.entries()) {
      const marker = wanted[index];
      if (!marker) {
        sprite.setVisible(false);
        continue;
      }
      const shape = MARKER_CLIPS.MarkerEnemy.shapes[marker.danger ? 1 : 0];
      const size = MARKER_SHAPE_FILES.find((f) => f.key === `unit-${shape}`);
      sprite
        .setTexture(`unit-${shape}`)
        .setPosition(view.x + marker.x, view.y + marker.y)
        .setAngle(marker.rotation)
        .setVisible(true);
      // `setDisplaySize`, not `setScale`: the texture is rasterised at 4x its
      // authored size, so a scale of 1 would draw it four times too big. The
      // same coupling `manifest.ts` names, and the boss multiplier rides on top.
      if (size) {
        sprite.setDisplaySize(size.nativeWidth * marker.scale, size.nativeHeight * marker.scale);
      }
    }

    /* ── the flag ────────────────────────────────────────────────────────── */
    const flag = this.flag ? flagMarker({ x: this.flag.x, y: this.flag.y }, view) : null;
    if (!flag) {
      this.flagMarkerSprite.setVisible(false);
      return;
    }

    const shape = MARKER_CLIPS.MarkerFlag.shapes[flag.frame - 1];
    const size = MARKER_SHAPE_FILES.find((f) => f.key === `unit-${shape}`);
    // `:721` starts the pulse when the countdown ends, so the count starts
    // there too rather than at scene create.
    const pulse = flagPulseScale(this.markerFrames);
    this.flagMarkerSprite
      .setTexture(`unit-${shape}`)
      .setPosition(view.x + flag.x, view.y + flag.y)
      .setVisible(true);
    if (size) {
      this.flagMarkerSprite.setDisplaySize(size.nativeWidth * pulse, size.nativeHeight * pulse);
    }
  }

  /**
   * `PartInterface.drawMinimap` (`:652-694`).
   *
   * **The order, the clipping and the arithmetic are all in `minimapPlan`**,
   * which returns the fills as a value. This method only paints them — so the
   * one part a scene test cannot reach is a `for` loop over `fillRect`, and
   * everything that could be wrong about the picture is driven in
   * `minimap.test.ts`.
   */
  private drawMinimap(): void {
    const g = this.minimap;
    g.clear();
    this.minimapFills = 0;

    /**
     * Re-anchored every frame, because the panel is a world object that has to
     * follow the camera. Cheaper than it looks — this method already walks
     * every enemy to redraw the dots.
     *
     * The safe-area insets come from `safeRect`, which is in **design** units;
     * a zoomed camera sees fewer world units than the viewport is wide, so
     * they are scaled before use. On a desktop window both are zero.
     */
    const view = this.cameras.main.worldView;
    const controller = getViewportController(this);
    const viewport = controller?.current;
    const safe = controller?.safeRect;
    const perDesign = viewport && viewport.logicalWidth > 0 ? view.width / viewport.logicalWidth : 1;
    // The DOM HUD's bottom row, in world units. A CSS-pixel quantity divided by
    // CSS pixels per world unit — not by the zoom, which is CSS-to-render.
    const worldPerCss = viewport && viewport.cssHeight > 0 ? view.height / viewport.cssHeight : 0;
    const hudClearance = HUD_BOTTOM_CLEARANCE_CSS * worldPerCss;
    // On a touch screen the aiming stick has the corner, and this goes over it.
    // Measured from the screen's edge, so the safe area is already in it.
    const overStick = useGameStore.getState().touchClearance * worldPerCss;
    const inset =
      viewport && safe
        ? {
            right: (viewport.logicalWidth - (safe.x + safe.width)) * perDesign,
            bottom: Math.max(
              overStick,
              (viewport.logicalHeight - (safe.y + safe.height)) * perDesign + hudClearance,
            ),
          }
        : { right: 0, bottom: hudClearance };
    const camera = this.cameras.main;
    const at = minimapScreenAnchor(
      { width: camera.width, height: camera.height, zoom: camera.zoom },
      inset,
      MINIMAP_MARGIN,
    );
    g.setPosition(at.x, at.y);
    // The mask is a separate object, so it has to be placed identically.
    this.minimapMaskShape.setPosition(at.x, at.y);

    for (const fill of minimapPlan({
      // The **live** camera, not the AS3's frozen 640x400 — see `minimap.ts`.
      camera: this.cameras.main.worldView,
      room: { width: this.roomWidth, height: this.roomHeight },
      enemies: this.enemies.map((enemy) => ({
        x: enemy.x,
        y: enemy.y,
        boss: enemy.enemyLevel === 'B',
      })),
      // Null on every mode but Flag, and once the last flag is taken — the same
      // condition as `levelMode == "Flag" && stage.contains(gameArea.flag)`.
      flag: this.flag ? { x: this.flag.x, y: this.flag.y } : null,
      tank: { x: this.player.x, y: this.player.y },
    })) {
      g.fillStyle(fill.colour, fill.alpha);
      if (fill.shape === 'circle') {
        /*
         * Drawn from the centre of the bounding box the plan carries, so the
         * dot marks the thing rather than sitting beside it. `fillCircle`
         * antialiases, which is what makes an unrounded position read as
         * smooth movement instead of a blurred square.
         */
        g.fillCircle(
          fill.rect.x + fill.rect.width / 2,
          fill.rect.y + fill.rect.height / 2,
          fill.rect.width / 2,
        );
      } else {
        g.fillRect(fill.rect.x, fill.rect.y, fill.rect.width, fill.rect.height);
      }
      this.minimapFills += 1;
    }
  }

  private layout(): void {
    const controller = getViewportController(this);
    if (controller) {
      applyViewportToScene(this, controller.current);
      this.applyRoomFillZoom();
      this.applyCameraBounds();
    }

    // Anchor in-canvas HUD text to the safe rect, not to the camera edge — on
    // a notched phone the camera edge is under the status bar.
    const safe = controller?.safeRect;
    this.hudText.setPosition((safe?.x ?? 0) + 12, (safe?.y ?? 0) + 10);

  }
}
