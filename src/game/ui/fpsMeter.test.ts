import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  createFpsMeter,
  recordFrame,
  DISCONTINUITY_MS,
  FPS_WINDOW_MS,
  HITCH_RATIO,
  type FpsSample,
} from './fpsMeter';

/** Feeds `count` frames of `deltaMs` and returns every sample that closed. */
function drive(deltaMs: number, count: number): FpsSample[] {
  const meter = createFpsMeter();
  const out: FpsSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const sample = recordFrame(meter, deltaMs);
    if (sample !== null) out.push(sample);
  }
  return out;
}

/**
 * The first sample from a steady rate, however many frames that takes.
 *
 * Frame counts are **not** hand-computed, because the obvious arithmetic is
 * wrong at the boundary: 15 frames of `1000/60` sums to 249.99999999999997,
 * which does not close a 250 ms window. Two tests were written that way and
 * both failed on the float, not on the module. Driving until it answers has no
 * such edge; the cap only stops a broken meter from hanging the suite.
 */
function firstSample(deltaMs: number): FpsSample {
  const meter = createFpsMeter();
  for (let i = 0; i < 100_000; i += 1) {
    const sample = recordFrame(meter, deltaMs);
    if (sample !== null) return sample;
  }
  throw new Error(`no sample after 100000 frames of ${deltaMs}ms`);
}

describe('the constants, stated rather than read back', () => {
  /*
   * These three are the whole specification, so they are pinned to the values
   * the module was designed around rather than to whatever it currently holds.
   * A test that asks the module what its own window is cannot tell a
   * deliberate 250 from a typo.
   */
  it('samples four times a second, calls a hitch 2x the mean, and drops frames over a second', () => {
    expect(FPS_WINDOW_MS).toBe(250);
    expect(HITCH_RATIO).toBe(2);
    expect(DISCONTINUITY_MS).toBe(1000);
  });
});

describe('the frame rate', () => {
  it('reads 144 for a steady 144 Hz', () => {
    expect(firstSample(1000 / 144).fps).toBe(144);
  });

  it('reads 60 for a steady 60 Hz', () => {
    // The counterpart. Without it, a function that returned a hardcoded 144
    // would pass the test above.
    expect(firstSample(1000 / 60).fps).toBe(60);
  });

  it('publishes once per window, not once per frame', () => {
    // The property the whole design rests on: at 144 Hz this is 144 calls and
    // must produce 4 samples, not 144. A per-frame event is what would make
    // the readout a measurable cost in the thing it measures.
    const samples = drive(1000 / 144, 144);
    expect(samples).toHaveLength(4);
  });

  it('answers nothing until a window has actually elapsed', () => {
    const meter = createFpsMeter();
    // 35 frames at 144 Hz is 243 ms — just under. Nothing may be published.
    for (let i = 0; i < 35; i += 1) expect(recordFrame(meter, 1000 / 144)).toBeNull();
    // And the 36th, which crosses 250 ms, must publish.
    expect(recordFrame(meter, 1000 / 144)).not.toBeNull();
  });
});

describe('the worst frame — the number an average hides', () => {
  it('reports the long frame at full size, not averaged away', () => {
    /*
     * The case the whole module exists for, with the arithmetic done by hand.
     *
     * A 144 Hz second with one 40 ms frame in it: 143 good frames of 6.944 ms
     * plus one of 40. The average is ~137 FPS, which looks nearly perfect —
     * and `worstMs` is 40, which does not.
     */
    const meter = createFpsMeter();
    let worstSeen = 0;
    let sampleCount = 0;
    for (let i = 0; i < 144; i += 1) {
      const sample = recordFrame(meter, i === 70 ? 40 : 1000 / 144);
      if (sample !== null) {
        sampleCount += 1;
        worstSeen = Math.max(worstSeen, sample.worstMs);
      }
    }
    expect(sampleCount).toBeGreaterThan(0);
    expect(worstSeen).toBe(40);
  });

  it('equals the frame time exactly when every frame is identical', () => {
    // The counterpart to the spike case: with nothing to stand out, the worst
    // frame is just the frame time. 6.944... rounds to 6.9.
    expect(firstSample(1000 / 144).worstMs).toBe(6.9);
  });

  it('resets between windows, so one spike does not stain later samples', () => {
    const meter = createFpsMeter();
    // A spike inside the first window.
    recordFrame(meter, 100);
    let first: FpsSample | null = null;
    while (first === null) first = recordFrame(meter, 1000 / 144);
    expect(first.worstMs).toBe(100);

    // The next window is clean and must say so — a meter that never cleared
    // `worstMs` would report 100 for the rest of the session.
    let second: FpsSample | null = null;
    while (second === null) second = recordFrame(meter, 1000 / 144);
    expect(second.worstMs).toBe(6.9);
  });
});

describe('the hitch flag', () => {
  it('stays off for a steady rate, however low', () => {
    /*
     * The important negative, and it is driven at *three* rates on purpose: a
     * hitch means "this frame stood out from its neighbours", not "the frame
     * rate is low". A steady 20 FPS is unpleasant and is not a hitch.
     */
    for (const hz of [144, 60, 20]) {
      expect(firstSample(1000 / hz).hitch, `${hz} Hz steady`).toBe(false);
    }
  });

  it('fires when one frame stands out, at 144 and at 60 alike', () => {
    /*
     * The counterpart, and the reason the threshold is a ratio.
     *
     * One dropped frame is 13.9 ms at 144 Hz and 33.3 ms at 60 — an absolute
     * millisecond cutoff would have to be wrong on one of them. Both are
     * driven here, and both must report a hitch from the same constant.
     */
    for (const hz of [144, 60]) {
      const frame = 1000 / hz;
      const meter = createFpsMeter();
      let sample: FpsSample | null = recordFrame(meter, frame * 3);
      while (sample === null) sample = recordFrame(meter, frame);
      expect(sample.hitch, `${hz} Hz with one long frame`).toBe(true);
    }
  });

  it('does not fire on a perfectly uniform window', () => {
    // The boundary: with every frame identical the worst frame *is* the mean,
    // a ratio of exactly 1. `>` rather than `>=` is what keeps this false.
    const sample = firstSample(10);
    expect(sample.worstMs).toBe(10);
    expect(sample.hitch).toBe(false);
  });
});

describe('frames that are not frames', () => {
  it('ignores a delta that is zero, negative or not a number', () => {
    const meter = createFpsMeter();
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(recordFrame(meter, bad), String(bad)).toBeNull();
    }
    // And none of them were counted: the meter is still untouched, so a real
    // frame after them behaves exactly as the first frame would.
    expect(meter.frames).toBe(0);
    expect(meter.elapsedMs).toBe(0);
    expect(meter.worstMs).toBe(0);
  });

  it('discards a backgrounded tab rather than pinning the readout to it', () => {
    const meter = createFpsMeter();
    // Five seconds is an alt-tab, not a slow frame.
    expect(recordFrame(meter, 5000)).toBeNull();
    expect(meter.frames).toBe(0);

    let sample: FpsSample | null = null;
    while (sample === null) sample = recordFrame(meter, 1000 / 144);
    // Had the 5000 been counted, this would read 5000 and the rate would be
    // meaningless for the whole window.
    expect(sample.worstMs).toBe(6.9);
    expect(sample.fps).toBe(144);
  });

  it('still counts a long frame that is under the discontinuity cut', () => {
    /*
     * The counterpart to the test above, and the one that keeps the cut
     * honest. 999 ms is dreadful and is a real frame; only something past a
     * full second is treated as the tab having gone away.
     */
    const meter = createFpsMeter();
    const sample = recordFrame(meter, DISCONTINUITY_MS - 1);
    expect(sample).not.toBeNull();
    expect(sample!.worstMs).toBe(999);
  });
});

describe('the scene actually calls it', () => {
  /*
   * **A source-shape test: it proves these lines are written, not that they
   * run.** `GameplayScene` cannot be constructed without Phaser, so this greps
   * the real file. It would still pass if the meter were never created or the
   * branch never taken — the browser is what settles that.
   *
   * It is here for one specific regression, and that one it does catch: **the
   * delta must be `rawDelta`.** Phaser smooths the `delta` it passes to
   * `update` (averaged over `deltaHistory`, with `smoothStep` on by default),
   * and smoothing is exactly the operation that hides the single long frames
   * this readout exists to find. Swapping one for the other is a one-word edit
   * that leaves every other test in this file green while making the feature
   * useless.
   */
  it('records with the unsmoothed rawDelta, and emits the sample', () => {
    const source = readFileSync('src/game/scenes/GameplayScene.ts', 'utf8');

    expect(source).toContain('recordFrame(this.fpsMeter, this.game.loop.rawDelta)');
    expect(source).toContain("GameEvents.emit('perf:fps', sample)");
    // Cleared on the way out, so a stale figure cannot outlive the scene.
    expect(source).toContain("GameEvents.emit('perf:fps', null)");

    // The counterpart that gives the first line its meaning: the smoothed
    // delta must not be what feeds the meter.
    expect(source).not.toContain('recordFrame(this.fpsMeter, delta)');
  });
});
