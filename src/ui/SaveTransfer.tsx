/**
 * Export and import a whole profile — the options screen's save transfer.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 * The desktop build keeps `localStorage` in a LevelDB database under
 * `%APPDATA%`, so "copy your save to the other PC" has no file to copy. The
 * only route before this was the DevTools console.
 *
 * ── The browser half, and nothing else ────────────────────────────────────
 * Files and the clipboard live here; the envelope's shape and validation live
 * in `save/saveTransfer.ts`; reading and writing storage lives in the scene.
 * **No Electron code is involved at all** — measured on the packaged app,
 * `file://` is a secure context there, so `navigator.clipboard` and the File
 * System Access API are both available. That is what let this ship without a
 * preload script or IPC, which would have meant opening the bridge that
 * `contextIsolation` exists to keep shut.
 *
 * ── The preview's two sides come from one code path ───────────────────────
 * "What you lose" is not read from `slotList`. It is produced by **decoding
 * our own export** of the live profile, so both halves of the comparison run
 * through the same `decodeEnvelope`. A second source could disagree with the
 * first — and the moment it did, the player would be reading a reassurance
 * that was not true of the thing about to be overwritten.
 */
import { useCallback, useEffect, useState } from 'react';

import { GameEvents } from '../game/events/GameEvents';
import {
  decodeEnvelope,
  suggestedFilename,
  TRANSFER_EXTENSION,
  type TransferSlotPreview,
} from '../game/save/saveTransfer';

/**
 * `showSaveFilePicker`, if this browser has it.
 *
 * Typed here rather than pulled from the DOM lib because the File System
 * Access API is not in every TS DOM version, and a global `any` would hide the
 * shape from every reader. Returning `null` when it is absent keeps the
 * fallback decision in one place.
 */
type SavePicker = (options: {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }> }>;

function savePicker(): SavePicker | null {
  const candidate = (globalThis as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  return typeof candidate === 'function' ? (candidate as SavePicker) : null;
}

type SaveOutcome = 'saved' | 'cancelled' | 'downloaded';

/**
 * Writes the text to a file the player chooses, or failing that, downloads it.
 *
 * **The picker is tried first and is allowed to be missing or blocked.** It
 * exists in the packaged app, but it needs a real user gesture and can refuse
 * on an opaque `file://` origin — neither of which can be established without
 * a click, so this asks at click time rather than deciding in advance. The
 * `<a download>` path works everywhere; the only difference is that the player
 * is told where the file went rather than choosing.
 *
 * A cancelled picker is **not** an error and must not fall through to the
 * download, or "no thanks" would still write a file.
 */
async function writeToFile(text: string, filename: string): Promise<SaveOutcome> {
  const picker = savePicker();

  if (picker) {
    try {
      const handle = await picker({
        suggestedName: filename,
        types: [
          {
            description: 'Circular Tank save',
            accept: { 'application/json': [TRANSFER_EXTENSION] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return 'saved';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Anything else — blocked on this origin, no permission — falls through.
    }
  }

  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked on the next tick: revoking synchronously can beat the download.
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 0);
  return 'downloaded';
}

/**
 * Asks the scene for the profile **now**, and returns its answer.
 *
 * The text held in component state is the profile as this screen opened. The
 * settings sit on the same screen, so exporting that copy wrote the volume and
 * switches from before the player changed them. The bus is synchronous, so the
 * reply arrives inside the emit and the click's user gesture is still live for
 * the file picker and the clipboard.
 *
 * Null when nothing answers, which callers treat as "nothing to export".
 */
function requestProfileText(): string | null {
  let text: string | null = null;
  const off = GameEvents.subscribe('save:exported', (reply) => {
    text = reply.text;
  });
  GameEvents.emit('ui:export-save', {});
  off();
  return text;
}

/** One side of the preview. */
function SlotList({ slots }: { slots: TransferSlotPreview[] }): React.ReactElement {
  const filled = slots.filter((slot) => slot.hasData);
  if (filled.length === 0) return <p className="save-transfer__none">Nothing saved</p>;

  return (
    <ul className="save-transfer__slots">
      {filled.map((slot) => (
        <li key={slot.slot}>
          <span className="save-transfer__slot-name">Slot {slot.slot}</span>
          <span className="save-transfer__slot-progress">{slot.progress}</span>
        </li>
      ))}
    </ul>
  );
}

export function SaveTransfer(): React.ReactElement {
  /**
   * The profile as `.ctsave` text, for the "before" side and to know the scene
   * has answered at all. **Not** the export payload: see `requestProfileText`.
   */
  const [profileText, setProfileText] = useState<string | null>(null);
  const [pending, setPending] = useState<{ text: string; slots: TransferSlotPreview[] } | null>(
    null,
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The scene owns storage, so the current profile is asked for, not read.
  useEffect(() => {
    const off = GameEvents.subscribe('save:exported', ({ text }) => setProfileText(text));
    GameEvents.emit('ui:export-save', {});
    return off;
  }, []);

  useEffect(() => {
    const off = GameEvents.subscribe('save:imported', (result) => {
      setPending(null);
      if (result.ok) {
        setError(null);
        setMessage('Save imported. Return to the menu to play it.');
        // Re-read, so the "before" side reflects what was just written rather
        // than the profile this screen opened with.
        GameEvents.emit('ui:export-save', {});
      } else {
        setMessage(null);
        setError(result.error ?? 'The save could not be imported.');
      }
    });
    return off;
  }, []);

  /** What the player currently has. Decoded from our own export — see the header. */
  const current = profileText === null ? null : decodeEnvelope(profileText);
  const currentSlots: TransferSlotPreview[] = current?.ok === true ? current.slots : [];

  const announce = useCallback((text: string) => {
    setError(null);
    setMessage(text);
  }, []);

  const offer = useCallback((text: string) => {
    const decoded = decodeEnvelope(text);
    if (!decoded.ok) {
      setMessage(null);
      setPending(null);
      setError(decoded.error);
      return;
    }
    setError(null);
    setMessage(null);
    setPending({ text, slots: decoded.slots });
  }, []);

  const onExportFile = useCallback(async () => {
    const text = requestProfileText();
    if (text === null) return;
    const outcome = await writeToFile(text, suggestedFilename());
    if (outcome === 'cancelled') return;
    announce(
      outcome === 'saved'
        ? 'Save exported.'
        : 'Save exported to your Downloads folder.',
    );
  }, [announce]);

  const onCopy = useCallback(async () => {
    const text = requestProfileText();
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      announce('Save code copied to the clipboard.');
    } catch {
      setMessage(null);
      setError('The clipboard is not available here. Use Export to file instead.');
    }
  }, [announce]);

  const onPaste = useCallback(async () => {
    try {
      offer(await navigator.clipboard.readText());
    } catch {
      setMessage(null);
      setError('The clipboard is not available here. Use Import from file instead.');
    }
  }, [offer]);

  const onPickFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      // Cleared so choosing the *same* file twice still fires a change event.
      event.target.value = '';
      if (!file) return;
      offer(await file.text());
    },
    [offer],
  );

  return (
    <div className="save-transfer">
      <h3 className="options__subtitle">Save transfer</h3>
      {/* One line at the card's width. It was two, which cost 24px in a
          column that was 17px over -- see the layout note in global.css. */}
      <p className="options__danger-note">All three slots and your settings.</p>

      {pending === null ? (
        <>
          <div className="save-transfer__row">
            <button
              type="button"
              className="gloss-pill options__reset"
              disabled={profileText === null}
              onClick={() => void onExportFile()}
            >
              <span className="options__reset-label">Export to file</span>
            </button>
            <label className="gloss-pill options__reset save-transfer__file">
              <span className="options__reset-label">Import from file</span>
              {/* A real file input, visually hidden but focusable — it needs no
                  Electron dialog and works in every build. */}
              <input
                type="file"
                accept={`${TRANSFER_EXTENSION},application/json`}
                onChange={(event) => void onPickFile(event)}
              />
            </label>
          </div>

          <div className="save-transfer__row save-transfer__row--secondary">
            <button
              type="button"
              className="gloss-pill options__reset"
              disabled={profileText === null}
              onClick={() => void onCopy()}
            >
              <span className="options__reset-label">Copy save code</span>
            </button>
            <button
              type="button"
              className="gloss-pill options__reset"
              onClick={() => void onPaste()}
            >
              <span className="options__reset-label">Paste save code</span>
            </button>
          </div>
        </>
      ) : (
        /*
         * The confirmation, and the reason it shows both sides.
         *
         * An import overwrites a campaign and cannot be undone. "Are you sure?"
         * on its own asks the player to guess; naming what arrives *and* what
         * goes is what makes the answer informed.
         */
        <div className="save-transfer__confirm" role="group" aria-label="Confirm import">
          <p className="save-transfer__warning">
            This replaces everything saved on this PC. It cannot be undone.
          </p>

          <div className="save-transfer__compare">
            <div>
              <h4 className="save-transfer__side">You have now</h4>
              <SlotList slots={currentSlots} />
            </div>
            <div>
              <h4 className="save-transfer__side">You would get</h4>
              <SlotList slots={pending.slots} />
            </div>
          </div>

          <div className="options__danger-actions">
            <button
              type="button"
              className="gloss-pill options__reset options__reset--confirm"
              onClick={() => GameEvents.emit('ui:import-save', { text: pending.text })}
            >
              <span className="options__reset-label">Replace my save</span>
            </button>
            <button
              type="button"
              className="gloss-pill options__reset"
              onClick={() => setPending(null)}
            >
              <span className="options__reset-label">Cancel</span>
            </button>
          </div>
        </div>
      )}

      {/* Polite: these follow an action the player just took, so they should be
          announced without interrupting. */}
      {message !== null && (
        <p className="save-transfer__message" role="status">
          {message}
        </p>
      )}
      {error !== null && (
        <p className="save-transfer__error" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
