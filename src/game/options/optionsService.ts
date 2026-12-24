/**
 * Installs the gameplay-options owner — the scene side of `ScreenOptions`.
 *
 * Mirrors `audio/soundService.ts`: React emits `ui:set-option`, this applies
 * it, persists it, and republishes so the checkboxes re-render. React never
 * writes the store and never holds a `Scene`.
 *
 * ── Why applying and persisting are one call ──────────────────────────────
 * The audio equivalent already learned this: a toggle that changes the live
 * value without writing, or writes without republishing, produces a control
 * that looks like it worked and reverts on the next launch — or one that never
 * moves. All three steps happen here so none can be forgotten at a call site.
 */

import type Phaser from 'phaser';

import { GameEvents } from '../events/GameEvents';
import { getOptionsStore } from '../save/optionsStore';
import { SaveStores } from '../save/SaveStore';
import { decodeEnvelope, encodeEnvelope, profileStoreNames } from '../save/saveTransfer';
import { getPlayerProfile, reloadPlayerProfile } from '../player/playerProfile';
import { withTutorialEnabled } from '../tutorial/tutorialState';
import {
  DEFAULT_GAMEPLAY_OPTIONS,
  readGameplayOptions,
  writeGameplayOptions,
  type GameplayOptions,
} from './gameplayOptions';
import {
  DEFAULT_AUDIO_OPTIONS,
  applyAudioOptions,
  readAudioOptions,
  writeAudioOptions,
} from '../audio/audioOptions';
import { getSoundManager } from '../audio/soundService';

/** Reads the stored preferences and publishes them to React. */
export function publishGameplayOptions(scene: Phaser.Scene): GameplayOptions {
  const options = readGameplayOptions(getOptionsStore(scene));
  GameEvents.emit('options:changed', options);
  return options;
}

/**
 * Applies one changed preference, persists it, republishes.
 *
 * The tutorial switch takes an extra step. `withTutorialEnabled` is kept
 * separate from `tutorialDefaultOn` on purpose — the first-run decision and the
 * restore must not collapse into "on every launch" — and it refuses to
 * resurrect a *completed* tutorial, so ticking the box on a finished profile
 * stores `true` and correctly leaves the tutorial off.
 */
/**
 * `SaveManager.resetOptions()` — everything in the options store, back to
 * defaults.
 *
 * ── It is the whole store, and that includes audio ────────────────────────
 * `:1144` is `optionsSave.clear()`, not a selective rewrite, and this port
 * keeps sound and music in the same store (`audioOptions.ts` writes
 * `soundOn`/`musicOn`/`soundVol`/`musicVol` there). So resetting the
 * checkboxes and leaving the volumes where they were would be a *narrower*
 * reset than the original's, which is the kind of quiet difference this
 * project records rather than ships.
 *
 * ── What it does not touch ────────────────────────────────────────────────
 * The game save. `resetOptions` never reaches `gameSave`, so money, progress,
 * medals and the known-enemy list all survive. Deleting a slot is a different
 * control on a different screen (`ui:delete-slot`).
 *
 * Routed through `setGameplayOption` rather than writing directly, because the
 * tutorial switch has a second step — restoring `tutorialOn`'s default has to
 * reach the profile as well as the store, and that rule already lives there.
 */
export function resetOptions(scene: Phaser.Scene): GameplayOptions {
  const store = getOptionsStore(scene);

  writeAudioOptions(store, DEFAULT_AUDIO_OPTIONS);
  const manager = getSoundManager(scene);
  // Apply to the live manager as well as the store: a reset that persisted
  // silence and left the music playing would look like it had not worked.
  if (manager) applyAudioOptions(manager, DEFAULT_AUDIO_OPTIONS);
  /*
   * Published from the values just committed, **not** through
   * `publishAudioOptions`. That reads the live `SoundManager` and returns early
   * when there is not one, so a reset in any context without a manager would
   * write the defaults and never tell React — the sliders would sit at the old
   * numbers until something else republished. Emitting what was written cannot
   * have that gap, and with a manager present the two agree, because
   * `applyAudioOptions` above just put these same values into it.
   */
  GameEvents.emit('audio:options', { ...DEFAULT_AUDIO_OPTIONS });

  // A full spread, so this is a *reset* rather than a merge over whatever the
  // player last set — `{ ...current, ...DEFAULT }` with every key present is
  // the defaults exactly, and `setGameplayOption` flushes and republishes.
  return setGameplayOption(scene, { ...DEFAULT_GAMEPLAY_OPTIONS });
}

export function setGameplayOption(
  scene: Phaser.Scene,
  change: Partial<GameplayOptions>,
): GameplayOptions {
  const store = getOptionsStore(scene);
  const next = { ...readGameplayOptions(store), ...change };

  writeGameplayOptions(store, next);
  store.flush();

  if (change.tutorialOn !== undefined) {
    const profile = getPlayerProfile(scene);
    profile.setTutorial(withTutorialEnabled(profile.tutorial, next.tutorialOn));
  }

  GameEvents.emit('options:changed', next);
  return next;
}

/**
 * The whole profile as `.ctsave` text.
 *
 * ── No `scene` parameter, unlike everything else here ─────────────────────
 * The other functions in this file need a scene because they reach for its
 * options store and its player profile. A profile transfer is over
 * `localStorage` itself, which is global, so a scene would be a parameter
 * taken only to look consistent — and an unused one is how a dead dependency
 * starts. The scene still *owns the call*: `OptionsScene` subscribes and React
 * only asks, which is the boundary rule.
 */
export function exportProfileText(stores: SaveStores = new SaveStores()): string {
  const names = profileStoreNames();
  return encodeEnvelope(stores.readProfile(names));
}

/**
 * Validates a `.ctsave` and applies it, or refuses and changes nothing.
 *
 * ── Re-validated here, even though the screen already did ─────────────────
 * The options screen decodes the text to draw its preview, so by the time this
 * runs the file has been checked once. It is checked again anyway: "the caller
 * checked" is not a guarantee the writer can rely on, this is the last step
 * before a campaign is overwritten, and `decodeEnvelope` is cheap.
 *
 * ── All or nothing ────────────────────────────────────────────────────────
 * `writeProfile` snapshots the previous values and restores them if any write
 * throws, so a quota failure partway through cannot leave one slot from the
 * new profile beside another from the old. A refusal is recoverable; a
 * half-applied import is a save that looks fine and is a chimera.
 */
export function applyProfileImport(
  text: string,
  stores: SaveStores = new SaveStores(),
): { ok: boolean; error?: string } {
  const decoded = decodeEnvelope(text);
  if (!decoded.ok) return { ok: false, error: decoded.error };

  try {
    stores.writeProfile(profileStoreNames(), decoded.envelope.stores);
  } catch (error) {
    // The rollback already ran inside `writeProfile`; this only reports.
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `The save could not be written: ${detail}` };
  }

  return { ok: true };
}

/**
 * Imports a profile into the **running game**, not only into storage.
 *
 * `applyProfileImport` writes `localStorage`, and two caches sit above it in
 * the registry: the shared options store and the `PlayerProfile`. Both answer
 * from the copy they read at construction and both write their whole object
 * back. Left alone, the next changed setting restored the old options and the
 * next save restored the old campaign, over the import the screen had just
 * reported as done.
 *
 * The options store is flushed *before* the write: `reload()` flushes pending
 * changes first, which afterwards would put the old settings over the new.
 *
 * A refused import touches nothing here either.
 */
export function importProfile(
  scene: Phaser.Scene,
  text: string,
): { ok: boolean; error?: string } {
  const options = getOptionsStore(scene);
  options.flush();

  const result = applyProfileImport(text);
  if (!result.ok) return result;

  options.reload();
  reloadPlayerProfile(scene);

  // The live manager too, or the old volume keeps playing and is what the next
  // `ui:set-audio` writes back: `saveOptions` reads the manager, not the store.
  const audio = readAudioOptions(options);
  const manager = getSoundManager(scene);
  if (manager) applyAudioOptions(manager, audio);
  GameEvents.emit('audio:options', audio);
  publishGameplayOptions(scene);

  return result;
}
