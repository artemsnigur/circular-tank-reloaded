/**
 * Moving a whole profile between machines — the `.ctsave` envelope.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 * The desktop build keeps `localStorage` in a **LevelDB database**
 * (`%APPDATA%\circular-tank\Local Storage\leveldb`), not a file anyone can
 * copy. Without this, moving a save between PCs means opening DevTools and
 * pasting a 1.3 KB string, which is not a thing to ask of a player.
 *
 * ── The whole profile, not one slot ───────────────────────────────────────
 * Four keys: three save slots and the options store. "Take my game with me"
 * means progress **and** settings — audio, volumes, difficulty, Show FPS — so
 * exporting one slot would answer a different question from the one anyone
 * asks.
 *
 * Each store's raw string is carried **verbatim**, not re-encoded. That side-
 * steps a quirk that would otherwise need handling: every slot store holds a
 * *full three-slot* save string with only its own slot populated, so decoding
 * and re-encoding would have to preserve two empty siblings for no gain. It
 * also means a round trip cannot lose a field this module has never heard of.
 *
 * ── Nothing here touches storage or the DOM ───────────────────────────────
 * Pure string in, pure string out. The scene owns reading and writing (the
 * React↔Phaser rule), and the browser half owns files and the clipboard. That
 * keeps the part most likely to be wrong — validation — drivable in a unit
 * test, which is where `saveTransfer.test.ts` drives it.
 */
import { isReadableVersion, slotVersion } from './saveVersion';
import { parseSlotFields } from './saveString';
import { readSaveDateTime, readWorldAndLevel } from './saveSlot';
import { OPTIONS_STORE, saveSlotStoreName } from './SaveStore';
import { SAVE_STRING_KEY } from '../player/playerProfile';
import { SLOT_NUMBERS } from './slotSummary';

/** Identifies the file as ours before anything else is trusted. */
export const TRANSFER_FORMAT = 'circular-tank-save';

/**
 * The envelope's own version, which is **not** the save schema's.
 *
 * `saveVersion.SAVE_SCHEMA_VERSION` describes the slot string; this describes
 * the wrapper around it. They move for different reasons — a new slot field
 * bumps the first, a new envelope key bumps this — and collapsing them into
 * one number would make either change break the other's compatibility story.
 */
export const TRANSFER_VERSION = 1;

/** Suggested filename extension. */
export const TRANSFER_EXTENSION = '.ctsave';

/** Every localStorage key a profile lives in. */
export function profileStoreNames(): string[] {
  return [...SLOT_NUMBERS.map((slot) => saveSlotStoreName(slot)), OPTIONS_STORE];
}

export interface SaveEnvelope {
  format: typeof TRANSFER_FORMAT;
  version: number;
  /** ISO timestamp, for the player's benefit only. Never read back as logic. */
  exported: string;
  /** Store name -> its raw serialised value, exactly as localStorage holds it. */
  stores: Record<string, string>;
}

/** One slot as the preview describes it. */
export interface TransferSlotPreview {
  slot: number;
  hasData: boolean;
  progress?: string;
  dateTime?: string;
}

export type DecodeResult =
  | { ok: true; envelope: SaveEnvelope; slots: TransferSlotPreview[] }
  | { ok: false; error: string };

/**
 * Builds the envelope from raw store contents.
 *
 * `stores` is whatever the caller read out of storage; a store that is absent
 * or empty is simply omitted, so a profile with two empty slots produces a
 * smaller file rather than one padded with `null`s.
 */
export function encodeEnvelope(
  stores: Record<string, string | null>,
  now: Date = new Date(),
): string {
  const kept: Record<string, string> = {};
  for (const name of profileStoreNames()) {
    const value = stores[name];
    if (typeof value === 'string' && value !== '') kept[name] = value;
  }

  const envelope: SaveEnvelope = {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exported: now.toISOString(),
    stores: kept,
  };

  // Indented: the file is meant to be inspectable when someone reports that an
  // import failed, and 1.3 KB does not need compressing.
  return JSON.stringify(envelope, null, 2);
}

/** Pulls the save string out of one store's serialised JSON value. */
function saveStringFrom(raw: string): string | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const value = (parsed as Record<string, unknown>)[SAVE_STRING_KEY];
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Reads and validates a `.ctsave`, and describes what is inside it.
 *
 * ── Every rejection is a message a player could act on ────────────────────
 * This is the one function standing between a mistyped file and someone's
 * campaign, so it refuses on anything it cannot fully account for rather than
 * doing its best. The failure that matters is not a crash — it is an import
 * that half-works and leaves a profile that looks fine and is not.
 *
 * **The slot-version check is the sharp one.** `isReadableVersion` is strict in
 * both directions: a slot written by a *newer* build is refused as
 * firmly as one written by an older, because decoding it would silently produce
 * a different game state rather than an error.
 */
export function decodeEnvelope(text: string): DecodeResult {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, error: 'The file is empty.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'This is not a save file — it is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'This is not a save file.' };
  }

  const record = parsed as Record<string, unknown>;

  if (record.format !== TRANSFER_FORMAT) {
    return { ok: false, error: 'This is not a Circular Tank save file.' };
  }

  if (typeof record.version !== 'number' || !Number.isInteger(record.version)) {
    return { ok: false, error: 'The save file does not say which version it is.' };
  }
  if (record.version > TRANSFER_VERSION) {
    return {
      ok: false,
      error: `This save was made by a newer version of the game (format ${record.version}).`,
    };
  }

  const stores = record.stores;
  if (!stores || typeof stores !== 'object' || Array.isArray(stores)) {
    return { ok: false, error: 'The save file has no data in it.' };
  }

  const storeRecord = stores as Record<string, unknown>;
  const known = new Set(profileStoreNames());

  // Every value must be a string, and every key must be one we own. An
  // unknown key is refused rather than ignored: this writes to localStorage,
  // and a file that can name arbitrary keys is a file that can write anywhere.
  for (const [name, value] of Object.entries(storeRecord)) {
    if (!known.has(name)) {
      return { ok: false, error: `The save file contains an unexpected entry (${name}).` };
    }
    if (typeof value !== 'string') {
      return { ok: false, error: `The save file's "${name}" entry is damaged.` };
    }
  }

  const slots: TransferSlotPreview[] = [];
  let anySlot = false;

  for (const slot of SLOT_NUMBERS) {
    const raw = storeRecord[saveSlotStoreName(slot)];
    if (typeof raw !== 'string') {
      slots.push({ slot, hasData: false });
      continue;
    }

    const saveString = saveStringFrom(raw);
    if (saveString === null) {
      return { ok: false, error: `Slot ${slot} in the save file is damaged.` };
    }

    const fields = parseSlotFields(saveString, slot);
    if (fields.length === 0) {
      slots.push({ slot, hasData: false });
      continue;
    }

    if (!isReadableVersion(slotVersion(fields))) {
      return {
        ok: false,
        error: `Slot ${slot} was written by a different version of the game and cannot be read.`,
      };
    }

    anySlot = true;
    slots.push({
      slot,
      hasData: true,
      progress: readWorldAndLevel(fields),
      dateTime: readSaveDateTime(fields),
    });
  }

  // A file with three empty slots is almost certainly a mistake — and applying
  // it would wipe a real profile and replace it with nothing, which is the
  // worst outcome this function exists to prevent.
  if (!anySlot) {
    return { ok: false, error: 'The save file contains no saved games.' };
  }

  return {
    ok: true,
    envelope: {
      format: TRANSFER_FORMAT,
      version: record.version,
      exported: typeof record.exported === 'string' ? record.exported : '',
      stores: storeRecord as Record<string, string>,
    },
    slots,
  };
}

/**
 * A filename with the date in it, so a folder of exports is sortable.
 *
 * `YYYY-MM-DD`, from local time rather than UTC: the player recognises the day
 * they made it, not the day it was in Greenwich.
 */
export function suggestedFilename(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `circular-tank-${stamp}${TRANSFER_EXTENSION}`;
}
