/**
 * The six gameplay options, their first-run defaults, and the two that differ
 * from the original — divergence `A13`.
 *
 * **Nothing pinned these before T135.** Both defaults were changed and all 3042
 * tests stayed green, which is exactly the state a value should not be in: the
 * table is transcribed from `SaveManager.as:824-831` and a silent edit to it
 * changes what every new player gets.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryBackend, SaveStore } from '../save/SaveStore';
import {
  ACHIEVEMENT_POPUP_KEY,
  AS3_DEFAULT_GAMEPLAY_OPTIONS,
  CROSSHAIR_KEY,
  DEFAULT_GAMEPLAY_OPTIONS,
  TUTORIAL_ON_KEY,
  optionsInitiated,
  readGameplayOptions,
  writeGameplayOptions,
} from './gameplayOptions';

let backend: MemoryBackend;

beforeEach(() => {
  backend = new MemoryBackend();
});

const store = () => new SaveStore('opts', backend);

describe('the AS3 baseline', () => {
  /**
   * Stated from the source, not read back out of the module. `:824-831` sets
   * every one of the six to `true` on a first run.
   */
  it('is all six on', () => {
    expect(AS3_DEFAULT_GAMEPLAY_OPTIONS).toEqual({
      crosshair: true,
      autoPause: true,
      windowUL: true,
      autoSelect: true,
      achievementPopUp: true,
      tutorialOn: true,
    });
  });
});

describe('the shipped defaults — divergence A13', () => {
  it('turns off the crosshair and the tutorial, and nothing else', () => {
    expect(DEFAULT_GAMEPLAY_OPTIONS.crosshair).toBe(false);
    expect(DEFAULT_GAMEPLAY_OPTIONS.tutorialOn).toBe(false);

    // The counterpart, and the reason this is a two-key divergence rather than
    // "the defaults changed": everything else still matches the AS3. A blanket
    // edit — all false, or a stray flip — passes the two lines above and fails
    // here.
    // `showFps` comes out here as well: it is a port addition with no AS3
    // counterpart, so it cannot take part in a comparison against one.
    const {
      crosshair: _c,
      tutorialOn: _t,
      showFps: _f,
      ...rest
    } = DEFAULT_GAMEPLAY_OPTIONS;
    const { crosshair: _ac, tutorialOn: _at, ...as3Rest } = AS3_DEFAULT_GAMEPLAY_OPTIONS;
    expect(rest).toEqual(as3Rest);
  });

  it('differs from the original in exactly two keys', () => {
    /*
     * Compared over the **AS3's** keys, not the port's.
     *
     * `AS3_DEFAULT_GAMEPLAY_OPTIONS` is now
     * `Omit<GameplayOptions, PortAddedOption>`, so `showFps` is not a key it
     * has -- which is the point: a port addition is not a divergence from the
     * original, it is something the original had no opinion about. Iterating
     * the port's keys would count it as a third difference and quietly rewrite
     * what divergence `A13` says.
     */
    type As3Key = keyof typeof AS3_DEFAULT_GAMEPLAY_OPTIONS;
    const differing = (Object.keys(AS3_DEFAULT_GAMEPLAY_OPTIONS) as As3Key[]).filter(
      (key) => DEFAULT_GAMEPLAY_OPTIONS[key] !== AS3_DEFAULT_GAMEPLAY_OPTIONS[key],
    );

    expect(differing.sort()).toEqual(['crosshair', 'tutorialOn']);
  });
});

describe('reading', () => {
  it('gives the defaults on a store that has never been written', () => {
    const fresh = store();
    expect(optionsInitiated(fresh)).toBe(false);
    expect(readGameplayOptions(fresh)).toEqual(DEFAULT_GAMEPLAY_OPTIONS);
  });

  /**
   * The branch `readGameplayOptions` documents: once initiated, a stored
   * `false` is the player's answer and must survive. With the crosshair now
   * defaulting off, the mirror case matters more than it did — a player who
   * turns it **on** must not have it reset by the default.
   */
  it('keeps a value the player chose against the default', () => {
    const written = store();
    writeGameplayOptions(written, { ...DEFAULT_GAMEPLAY_OPTIONS, crosshair: true });
    // `writeGameplayOptions` sets; the caller flushes. Reopening without this
    // reads the backend, which has not been written yet.
    written.flush();

    const reopened = store();
    expect(optionsInitiated(reopened)).toBe(true);
    expect(readGameplayOptions(reopened).crosshair).toBe(true);
    // And the other direction on a key that defaults on.
    expect(readGameplayOptions(reopened).autoPause).toBe(true);
  });

  it('keeps a stored false rather than treating it as absent', () => {
    const written = store();
    writeGameplayOptions(written, { ...DEFAULT_GAMEPLAY_OPTIONS, achievementPopUp: false });
    written.flush();

    expect(readGameplayOptions(store()).achievementPopUp).toBe(false);
  });

  it('writes under the AS3 key names', () => {
    // The keys are the original `SharedObject` field names; renaming one would
    // orphan every existing player's preference.
    const written = store();
    writeGameplayOptions(written, DEFAULT_GAMEPLAY_OPTIONS);

    expect(written.has(CROSSHAIR_KEY)).toBe(true);
    expect(written.has(TUTORIAL_ON_KEY)).toBe(true);
    expect(written.has(ACHIEVEMENT_POPUP_KEY)).toBe(true);
    expect(CROSSHAIR_KEY).toBe('optionCrosshairOn');
    expect(ACHIEVEMENT_POPUP_KEY).toBe('achievementPopUp');
  });
});

describe('showFps -- an option this port added', () => {
  it('is off for a new player', () => {
    // A diagnostic, not a feature. It has to be asked for.
    expect(DEFAULT_GAMEPLAY_OPTIONS.showFps).toBe(false);
    expect(readGameplayOptions(store()).showFps).toBe(false);
  });

  it('survives a write and a fresh read -- the persistence requirement', () => {
    /*
     * The requirement in its own words: the preference is saved to the local
     * settings. Driven through a real `SaveStore` over a `MemoryBackend`
     * rather than by asserting the key is written, because "the setter was
     * called" and "the value comes back" are different claims and only the
     * second is what a player experiences on the next launch.
     */
    const first = store();
    writeGameplayOptions(first, { ...DEFAULT_GAMEPLAY_OPTIONS, showFps: true });
    first.flush();

    // A different SaveStore over the same backend: a fresh launch, not the
    // same object answering from memory.
    expect(readGameplayOptions(store()).showFps).toBe(true);
  });

  it('stores a chosen false rather than falling back to the default', () => {
    /*
     * The counterpart, and the one that actually bites. A stored `false` and
     * an absent key look identical to a naive read, so a "default when
     * missing" implementation passes the test above and silently turns the
     * readout back on for anyone who switches it off. `optionsInitiated` is
     * what separates them.
     */
    const first = store();
    writeGameplayOptions(first, { ...DEFAULT_GAMEPLAY_OPTIONS, showFps: true });
    first.flush();
    expect(readGameplayOptions(store()).showFps).toBe(true);

    const second = store();
    writeGameplayOptions(second, { ...DEFAULT_GAMEPLAY_OPTIONS, showFps: false });
    second.flush();
    expect(readGameplayOptions(store()).showFps).toBe(false);
    expect(optionsInitiated(store())).toBe(true);
  });

  it('leaves the other options alone', () => {
    // Turning the readout on must not disturb anything else in the store --
    // the whole object is rewritten on every save, so a mistake here is a
    // silent reset of five real preferences.
    const chosen = {
      ...DEFAULT_GAMEPLAY_OPTIONS,
      crosshair: true,
      autoPause: false,
      showFps: true,
    };
    const first = store();
    writeGameplayOptions(first, chosen);
    first.flush();

    expect(readGameplayOptions(store())).toEqual(chosen);
  });
});
