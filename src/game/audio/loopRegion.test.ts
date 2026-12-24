/**
 * The lengths are checked against the real files, and the rule against a buffer
 * built by hand. What neither can show is a browser playing the join; that was
 * recorded from Chromium and WebKit, and the figures are in the audit (`A107`).
 */
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';

import { LOOPS, MUSIC } from '../../assets/audioManifest';
import { PhaserAudioBackend, audioKeyFor } from './PhaserAudioBackend';
import { MUSIC_TEMPO, loopRegion, musicSeconds } from './loopRegion';

const RATE = 1000;

/** `lead` silent samples, `sound` audible ones, `trail` silent. */
function padded(lead: number, sound: number, trail: number): Float32Array {
  return new Float32Array(lead + sound + trail).fill(0.5, lead, lead + sound);
}

describe('how long each track is', () => {
  it.each(MUSIC.map((track) => [track.name, track.file] as const))(
    '%s leaves the padding an encoder adds, and no more',
    (name, file) => {
      /*
       * LAME puts 576 samples in front, the decoder adds 529, and the end is
       * filled out to a whole frame and a flush. So a file is between 1105
       * samples and three frames more longer than what went in. One beat too
       * many does not fit in the file and one too few leaves 20000 over, which
       * is what makes the count checkable.
       *
       * The files are nothing but frames of 1152 samples, 261 bytes each, so
       * the size gives the count.
       */
      const frames = statSync(resolve('src/assets/audio', file)).size / 261;
      expect(Number.isInteger(frames)).toBe(true);
      const padding = frames * 1152 - musicSeconds(name) * 44100;
      expect(padding).toBeGreaterThan(1105);
      expect(padding).toBeLessThan(1105 + 3 * 1152);
    },
  );

  it('counts whole bars, as a loop has to', () => {
    for (const { beats } of Object.values(MUSIC_TEMPO)) expect(beats % 4).toBe(0);
    // 144 beats at 100 a minute, worked by hand.
    expect(musicSeconds('Menu')).toBeCloseTo(86.4, 9);
  });
});

describe('the part that repeats', () => {
  it('starts at the first sound and lasts exactly as long as the music', () => {
    expect(loopRegion(padded(35, 960, 40), RATE, 1)).toEqual({ start: 0.035, duration: 1 });
  });

  it('keeps a quiet ending, which cutting at the last sound would drop', () => {
    // Without a length, all there is to go by is the sound.
    expect(loopRegion(padded(35, 900, 100), RATE, 1)?.duration).toBe(1);
    expect(loopRegion(padded(35, 900, 100), RATE)?.duration).toBe(0.9);
  });

  it('follows a decoder that has already dropped some of the padding', () => {
    // Same track, 20 samples less in front: the region moves with it.
    expect(loopRegion(padded(15, 960, 60), RATE, 1)).toEqual({ start: 0.015, duration: 1 });
  });

  it('leaves alone what it cannot fit', () => {
    expect(loopRegion(padded(35, 900, 0), RATE, 1)).toBeNull();
    expect(loopRegion(new Float32Array(100), RATE)).toBeNull();
  });
});

describe('the backend', () => {
  function play(cached: unknown): { added: ReturnType<typeof vi.fn>; played: ReturnType<typeof vi.fn> } {
    const added = vi.fn();
    const played = vi.fn();
    const sound = { addMarker: added, play: played, stop: vi.fn(), destroy: vi.fn() };
    const game = {
      cache: { audio: { exists: () => true, get: () => cached } },
      sound: { add: () => sound },
    };
    const backend = new PhaserAudioBackend({ game } as unknown as Phaser.Scene);
    backend.startLoop('Burning', LOOPS[1].file);
    return { added, played };
  }

  it('repeats only the region', () => {
    const { added, played } = play({ sampleRate: RATE, getChannelData: () => padded(35, 900, 40) });
    expect(added).toHaveBeenCalledWith({
      name: 'loop',
      start: 0.035,
      duration: 0.9,
      config: { loop: true, volume: 0 },
    });
    expect(played).toHaveBeenCalledWith('loop');
  });

  it('and loops the whole file where there are no samples to read', () => {
    const { added, played } = play([{ src: audioKeyFor(LOOPS[1].file) }]);
    expect(added).not.toHaveBeenCalled();
    expect(played).toHaveBeenCalledWith();
  });
});
