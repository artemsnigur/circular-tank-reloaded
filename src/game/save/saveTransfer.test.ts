/**
 * The `.ctsave` envelope, and the validation standing in front of a profile.
 *
 * ── Why this file leans so hard on the rejection paths ────────────────────
 * `decodeEnvelope` is the only thing between a wrong file and someone's
 * campaign. The failure that matters is **not** a crash: it is an import that
 * half-works, leaving a profile that looks fine and is not. Every branch that
 * refuses is driven here, and each is paired with a case that *accepts*, so a
 * function that refused everything could not pass.
 */
import { describe, expect, it } from 'vitest';

import {
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
  TRANSFER_EXTENSION,
  decodeEnvelope,
  encodeEnvelope,
  profileStoreNames,
  suggestedFilename,
} from './saveTransfer';
import { OPTIONS_STORE, saveSlotStoreName } from './SaveStore';
import { SAVE_STRING_KEY } from '../player/playerProfile';
import { createInitialSaveSlot, writeSaveSlot } from './saveSlot';
import { EMPTY_SAVE_STRING } from './saveString';
import { SAVE_SCHEMA_VERSION } from './saveVersion';

/**
 * A real slot string, built by the game's own encoder.
 *
 * **Progress is what the preview reads, not `previousWorld`/`previousLevel`.**
 * `wl` is `formatWorldAndLevel(progress, ...)` (`saveSlot.ts:142`), derived
 * from the medal table — so a fixture that set only the "previous" fields
 * produced a save labelled `World 1  Level 1` and the round-trip assertion
 * failed for the right reason. Clearing world 1 outright is what makes the
 * label mean something.
 */
function slotString(slot: number): string {
  const data = createInitialSaveSlot();
  // World 1 cleared on every difficulty; nothing beyond it.
  data.levelSelect.progress[0] = data.levelSelect.progress[0].map(
    () => [3, 3, 3] as [number, number, number],
  );
  return writeSaveSlot(EMPTY_SAVE_STRING, slot, data, { now: new Date('2026-08-23T09:00:00Z') });
}

/** One store's value, in the shape `SaveStore` serialises. */
function storeValue(slot: number): string {
  return JSON.stringify({ [SAVE_STRING_KEY]: slotString(slot) });
}

/** A valid profile with slot 1 filled and options present. */
function validStores(): Record<string, string> {
  return {
    [saveSlotStoreName(1)]: storeValue(1),
    [OPTIONS_STORE]: JSON.stringify({ optionsInitiated: true, optionShowFps: true }),
  };
}

function validText(): string {
  return encodeEnvelope(validStores());
}

/** Decode, and fail the test loudly if it refused. */
function decodeOk(text: string) {
  const result = decodeEnvelope(text);
  if (!result.ok) throw new Error(`expected a valid envelope, got: ${result.error}`);
  return result;
}

/** Decode, and fail the test loudly if it accepted. */
function decodeErr(text: string): string {
  const result = decodeEnvelope(text);
  if (result.ok) throw new Error('expected the envelope to be refused, but it was accepted');
  return result.error;
}

describe('the envelope, stated rather than read back', () => {
  it('carries the format tag, version and extension the file contract names', () => {
    // The three constants a file on disk is identified by. Pinned to the
    // decision, not to whatever the module currently holds — a silent change
    // to any of them breaks every previously exported file.
    expect(TRANSFER_FORMAT).toBe('circular-tank-save');
    expect(TRANSFER_VERSION).toBe(1);
    expect(TRANSFER_EXTENSION).toBe('.ctsave');
  });

  it('covers exactly the four stores a profile lives in', () => {
    expect(profileStoreNames().sort()).toEqual(
      ['CircularTankOptions', 'CircularTankSave1', 'CircularTankSave2', 'CircularTankSave3'].sort(),
    );
  });
});

describe('encoding', () => {
  it('round-trips a profile and describes what is in it', () => {
    const { envelope, slots } = decodeOk(validText());

    expect(envelope.stores[saveSlotStoreName(1)]).toBe(validStores()[saveSlotStoreName(1)]);
    expect(envelope.stores[OPTIONS_STORE]).toBe(validStores()[OPTIONS_STORE]);

    expect(slots.map((s) => s.hasData)).toEqual([true, false, false]);
    // World 1 is cleared, so the furthest reached is the start of world 2.
    expect(slots[0].progress).toContain('World 2');
    expect(slots[0].progress).toContain('Level 1');
    expect(slots[0].dateTime).toBeTruthy();
  });

  it('carries the store strings verbatim, not re-encoded', () => {
    /*
     * The property the design rests on. Each slot store holds a *full
     * three-slot* save string with only its own slot populated; re-encoding
     * would have to preserve the two empty siblings for no gain, and would
     * silently drop any field this module has never heard of.
     */
    const stores = validStores();
    const { envelope } = decodeOk(encodeEnvelope(stores));

    for (const [name, value] of Object.entries(stores)) {
      expect(envelope.stores[name], name).toBe(value);
    }
  });

  it('omits empty and absent stores rather than padding them', () => {
    const text = encodeEnvelope({
      [saveSlotStoreName(1)]: storeValue(1),
      [saveSlotStoreName(2)]: '',
    });
    const { envelope } = decodeOk(text);

    expect(Object.keys(envelope.stores)).toEqual([saveSlotStoreName(1)]);
  });

  it('ignores a key that is not part of a profile', () => {
    // The counterpart to the unknown-key rejection below: `encodeEnvelope`
    // filters on the way out, so a caller handing it a stray key cannot
    // produce a file that its own decoder would refuse.
    const text = encodeEnvelope({
      ...validStores(),
      SomethingElse: 'nope',
    });

    expect(text).not.toContain('SomethingElse');
    expect(decodeOk(text).ok).toBe(true);
  });

  it('writes a readable, inspectable file', () => {
    // It is meant to be openable in a text editor when someone reports that an
    // import failed. Indented JSON, not a minified blob.
    expect(validText()).toContain('\n  "format"');
  });
});

describe('rejections — each one a message a player could act on', () => {
  it('refuses an empty file', () => {
    expect(decodeErr('')).toMatch(/empty/i);
    expect(decodeErr('   \n  ')).toMatch(/empty/i);
  });

  it('refuses text that is not JSON', () => {
    expect(decodeErr('this is my save honest')).toMatch(/not valid JSON/i);
  });

  it('refuses JSON that is not an object', () => {
    expect(decodeErr('[1,2,3]')).toMatch(/not a save file/i);
    expect(decodeErr('"a string"')).toMatch(/not a save file/i);
    expect(decodeErr('null')).toMatch(/not a save file/i);
  });

  it('refuses a file from a different program', () => {
    const foreign = JSON.stringify({ format: 'some-other-game', version: 1, stores: {} });
    expect(decodeErr(foreign)).toMatch(/not a Circular Tank save/i);
  });

  it('refuses a file with no version, or a non-integer one', () => {
    const noVersion = JSON.stringify({ format: TRANSFER_FORMAT, stores: validStores() });
    expect(decodeErr(noVersion)).toMatch(/which version/i);

    const fractional = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: 1.5,
      stores: validStores(),
    });
    expect(decodeErr(fractional)).toMatch(/which version/i);
  });

  it('refuses a file from a newer build, and accepts an equal one', () => {
    /*
     * Directional on purpose, and the pair is the point. A *newer* envelope may
     * contain keys this build would silently ignore, so it is refused; the
     * current version must still be accepted, or the check would be a blanket
     * "no".
     */
    const newer = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION + 1,
      stores: validStores(),
    });
    expect(decodeErr(newer)).toMatch(/newer version/i);

    const same = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exported: '',
      stores: validStores(),
    });
    expect(decodeOk(same).ok).toBe(true);
  });

  it('refuses a file with no stores object', () => {
    for (const stores of [undefined, null, 'text', 42, []]) {
      const text = JSON.stringify({ format: TRANSFER_FORMAT, version: 1, stores });
      expect(decodeErr(text), JSON.stringify(stores)).toMatch(/no data in it/i);
    }
  });

  it('refuses a store key it does not own', () => {
    /*
     * **The security-shaped one.** Applying an envelope writes its keys into
     * localStorage, so a file that can name arbitrary keys is a file that can
     * write anywhere in the origin. Unknown keys are refused rather than
     * skipped, because skipping would apply the rest and look like success.
     */
    const text = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: 1,
      stores: { ...validStores(), 'evil-key': 'payload' },
    });
    expect(decodeErr(text)).toMatch(/unexpected entry \(evil-key\)/);
  });

  it('refuses a store whose value is not a string', () => {
    const text = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: 1,
      stores: { ...validStores(), [OPTIONS_STORE]: { nested: true } },
    });
    expect(decodeErr(text)).toMatch(/damaged/i);
  });

  it('refuses a slot whose value is not the shape a store holds', () => {
    const text = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: 1,
      stores: { [saveSlotStoreName(1)]: 'not json at all' },
    });
    expect(decodeErr(text)).toMatch(/Slot 1 .*damaged/i);
  });

  it('refuses a file whose slots are all empty', () => {
    /*
     * Applying it would wipe a real profile and replace it with nothing —
     * the worst outcome this function exists to prevent, and the one a naive
     * "it parsed, ship it" would wave through.
     */
    const text = JSON.stringify({
      format: TRANSFER_FORMAT,
      version: 1,
      stores: { [OPTIONS_STORE]: JSON.stringify({ optionsInitiated: true }) },
    });
    expect(decodeErr(text)).toMatch(/no saved games/i);
  });
});

describe('the slot schema version — strict in both directions', () => {
  /**
   * `isReadableVersion` refuses a slot written by a *newer* build as firmly as
   * an older one, because decoding it would silently produce a different
   * game state rather than an error. Both directions are driven, on otherwise
   * identical input, so neither can be satisfied by a blanket refusal.
   */
  const withSlotVersion = (version: number | string): string => {
    const patched = slotString(1).replace(`sv=${SAVE_SCHEMA_VERSION};`, `sv=${version};`);
    // The rewrite must actually have happened, or this test would be checking
    // an unmodified string and passing for the wrong reason.
    expect(patched).not.toBe(slotString(1));
    return JSON.stringify({
      format: TRANSFER_FORMAT,
      version: 1,
      stores: { [saveSlotStoreName(1)]: JSON.stringify({ [SAVE_STRING_KEY]: patched }) },
    });
  };

  it('accepts the current schema version', () => {
    expect(decodeOk(validText()).ok).toBe(true);
  });

  it('refuses an older slot', () => {
    expect(decodeErr(withSlotVersion(SAVE_SCHEMA_VERSION - 1))).toMatch(
      /Slot 1 was written by a different version/i,
    );
  });

  it('refuses a newer slot', () => {
    expect(decodeErr(withSlotVersion(SAVE_SCHEMA_VERSION + 1))).toMatch(
      /Slot 1 was written by a different version/i,
    );
  });
});

describe('the suggested filename', () => {
  it('leads with the date, in local time, so a folder of exports sorts', () => {
    // Local, not UTC: the player recognises the day they made it. Built from
    // local getters so the assertion cannot drift with the runner's timezone.
    const now = new Date(2026, 7, 23, 14, 30);
    expect(suggestedFilename(now)).toBe('circular-tank-2026-08-23.ctsave');
  });

  it('pads single-digit months and days', () => {
    expect(suggestedFilename(new Date(2026, 0, 5))).toBe('circular-tank-2026-01-05.ctsave');
  });
});
