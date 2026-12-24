/**
 * The save-transfer UI, end to end from the bus to the screen.
 *
 * `saveTransfer.test.ts` proves the envelope and its validation. This proves
 * the screen **reaches** them: that it asks the scene for the profile rather
 * than reading storage, that a bad file is refused before anything is offered,
 * and — the one that matters — that nothing is imported until the player has
 * seen what they would lose and confirmed it.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SaveTransfer } from './SaveTransfer';
import { GameEvents } from '../game/events/GameEvents';
import { encodeEnvelope, TRANSFER_FORMAT } from '../game/save/saveTransfer';
import { saveSlotStoreName, OPTIONS_STORE } from '../game/save/SaveStore';
import { SAVE_STRING_KEY } from '../game/player/playerProfile';
import { createInitialSaveSlot, writeSaveSlot } from '../game/save/saveSlot';
import { EMPTY_SAVE_STRING } from '../game/save/saveString';

/** A profile whose slot 1 has cleared `worlds` worth of levels. */
function profileText(worlds: number): string {
  const data = createInitialSaveSlot();
  for (let w = 0; w < worlds; w += 1) {
    data.levelSelect.progress[w] = data.levelSelect.progress[w].map(
      () => [3, 3, 3] as [number, number, number],
    );
  }
  const slot = writeSaveSlot(EMPTY_SAVE_STRING, 1, data, { now: new Date('2026-08-23T09:00:00Z') });
  return encodeEnvelope({
    [saveSlotStoreName(1)]: JSON.stringify({ [SAVE_STRING_KEY]: slot }),
    [OPTIONS_STORE]: JSON.stringify({ optionsInitiated: true }),
  });
}

/** Emits from the scene: React asks, the scene answers. */
let exportRequests = 0;
let imports: string[] = [];

beforeEach(() => {
  exportRequests = 0;
  imports = [];
  GameEvents.on('ui:export-save', () => {
    exportRequests += 1;
    // One cleared world — this is what the player "has now".
    GameEvents.emit('save:exported', { text: profileText(1) });
  });
  GameEvents.on('ui:import-save', ({ text }) => imports.push(text));
});

afterEach(() => {
  GameEvents.removeAllListeners();
});

/**
 * Hands the component a file, as the file input would.
 *
 * **`text()` is stubbed because jsdom omits it, not because the component
 * needs help.** `File.prototype.text` is standard and present in Chromium,
 * which is what both the browser build and the Electron build run; jsdom
 * implements neither `text()` nor `arrayBuffer()` (checked). Without the
 * stub these tests time out on a gap in the harness and read as a broken
 * import path, which is the opposite of the truth.
 */
async function chooseFile(text: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input rendered');

  const file = new File([text], 'save.ctsave', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });

  await act(async () => {
    fireEvent.change(input);
    // The handler awaits `file.text()`; let that microtask settle.
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('asking the scene, not reading storage', () => {
  it('requests the profile on mount', () => {
    // The boundary rule: React never touches the save store. The only way the
    // screen can know what the player has is to ask.
    render(<SaveTransfer />);
    expect(exportRequests).toBe(1);
  });

  it('offers export only once the scene has answered', () => {
    // Before the answer there is nothing to write, so the button must not be
    // pressable — a click then would export an empty string over a real file.
    GameEvents.removeAllListeners();
    render(<SaveTransfer />);

    expect(screen.getByRole('button', { name: /Export to file/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Copy save code/ })).toBeDisabled();
  });

  it('enables export when the profile arrives', () => {
    render(<SaveTransfer />);
    expect(screen.getByRole('button', { name: /Export to file/ })).toBeEnabled();
  });
});

describe('importing is confirmed, never immediate', () => {
  it('shows both sides before anything is written', async () => {
    render(<SaveTransfer />);
    await chooseFile(profileText(3));

    await waitFor(() => expect(screen.getByText(/cannot be undone/i)).toBeInTheDocument());

    // Both halves of the trade are named. "You have now" comes from decoding
    // the scene's own export, so the two sides run through one code path.
    expect(screen.getByText('You have now')).toBeInTheDocument();
    expect(screen.getByText('You would get')).toBeInTheDocument();

    // The incoming save reached world 4; the current one only world 2.
    expect(screen.getByText(/World 4/)).toBeInTheDocument();
    expect(screen.getByText(/World 2/)).toBeInTheDocument();

    // And crucially: nothing has been applied yet.
    expect(imports).toEqual([]);
  });

  it('writes only when the player confirms', async () => {
    const incoming = profileText(3);
    render(<SaveTransfer />);
    await chooseFile(incoming);
    await waitFor(() => expect(screen.getByText(/cannot be undone/i)).toBeInTheDocument());

    act(() => {
      screen.getByRole('button', { name: /Replace my save/ }).click();
    });

    // Exactly once, and the text handed over is the file as read.
    expect(imports).toEqual([incoming]);
  });

  it('writes nothing when the player cancels', async () => {
    render(<SaveTransfer />);
    await chooseFile(profileText(3));
    await waitFor(() => expect(screen.getByText(/cannot be undone/i)).toBeInTheDocument());

    act(() => {
      screen.getByRole('button', { name: /^Cancel$/ }).click();
    });

    // The counterpart to the test above. Without it, a component that never
    // imported at all would pass "writes nothing when cancelled".
    expect(imports).toEqual([]);
    expect(screen.queryByText(/cannot be undone/i)).toBeNull();
    // A `<label>` wrapping the file input, not a button -- so this asserts by
    // its accessible name, which also proves the input is properly labelled.
    expect(screen.getByLabelText(/Import from file/)).toBeInTheDocument();
  });

  it('re-asks for the profile after a successful import', () => {
    render(<SaveTransfer />);
    const before = exportRequests;

    act(() => {
      GameEvents.emit('save:imported', { ok: true });
    });

    // The "you have now" side must reflect what was just written, not the
    // profile this screen opened with.
    expect(exportRequests).toBe(before + 1);
    expect(screen.getByText(/Save imported/i)).toBeInTheDocument();
  });
});

describe('a bad file is refused before it is offered', () => {
  it('reports the reason and offers no confirmation', async () => {
    render(<SaveTransfer />);
    await chooseFile('{"format":"some-other-game","version":1,"stores":{}}');

    await waitFor(() =>
      expect(screen.getByText(/not a Circular Tank save/i)).toBeInTheDocument(),
    );

    // No confirm step at all — there is nothing to confirm.
    expect(screen.queryByText(/cannot be undone/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Replace my save/ })).toBeNull();
    expect(imports).toEqual([]);
  });

  it('refuses a file whose slots are all empty', async () => {
    // The case that would wipe a profile and replace it with nothing.
    render(<SaveTransfer />);
    await chooseFile(
      JSON.stringify({
        format: TRANSFER_FORMAT,
        version: 1,
        stores: { [OPTIONS_STORE]: JSON.stringify({ optionsInitiated: true }) },
      }),
    );

    await waitFor(() => expect(screen.getByText(/no saved games/i)).toBeInTheDocument());
    expect(imports).toEqual([]);
  });

  it('surfaces a failure reported by the scene', () => {
    render(<SaveTransfer />);
    act(() => {
      GameEvents.emit('save:imported', { ok: false, error: 'The save could not be written: nope' });
    });

    expect(screen.getByText(/could not be written: nope/)).toBeInTheDocument();
  });
});

/**
 * The settings are on the same screen as the export buttons, so the profile
 * can change after this component mounted. Both routes out must carry what is
 * stored at the click.
 */
describe('exports the profile as it is at the click', () => {
  /** A scene whose answer differs per request, as it does when a setting moves. */
  const answering = (): { current: string } => {
    GameEvents.removeAllListeners();
    const stored = { current: 'as opened' };
    GameEvents.on('ui:export-save', () => {
      GameEvents.emit('save:exported', { text: stored.current });
    });
    return stored;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('copies the current profile, not the one the screen opened with', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const stored = answering();
    render(<SaveTransfer />);

    stored.current = 'after the volume moved';
    await act(async () => {
      screen.getByRole('button', { name: /Copy save code/ }).click();
      await Promise.resolve();
    });

    expect(writeText.mock.calls).toEqual([['after the volume moved']]);
  });

  it('writes the current profile to a file', async () => {
    const write = vi.fn(() => Promise.resolve());
    vi.stubGlobal('showSaveFilePicker', () =>
      Promise.resolve({
        createWritable: () => Promise.resolve({ write, close: () => Promise.resolve() }),
      }),
    );
    const stored = answering();
    render(<SaveTransfer />);

    stored.current = 'after the volume moved';
    act(() => screen.getByRole('button', { name: /Export to file/ }).click());

    await waitFor(() => expect(screen.getByText('Save exported.')).toBeInTheDocument());
    expect(write.mock.calls).toEqual([['after the volume moved']]);
  });
});
